from fastapi import FastAPI, Query, Depends, HTTPException, status
import asyncpg
import os
from pydantic import BaseModel
from typing import List
from datetime import datetime
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

app = FastAPI(title="FlowLens API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/flowlens")
SECRET_PASS = os.getenv("FLOWLENS_SECRET_PASS", "admin")

security = HTTPBearer()

def verify_token(credentials: HTTPAuthorizationCredentials = Depends(security)):
    if credentials.credentials != "flowlens-valid-session-token":
        raise HTTPException(status_code=401, detail="Invalid token")
    return credentials.credentials

def get_time_params(range_str: str):
    if range_str == '15m':
        return "15 minutes", 900, "minute", 60
    elif range_str == '1h':
        return "1 hour", 3600, "minute", 60
    elif range_str == '6h':
        return "6 hours", 21600, "5 minutes", 300
    elif range_str == '24h':
        return "24 hours", 86400, "1 hour", 3600
    return "1 hour", 3600, "minute", 60 # Default

@app.on_event("startup")
async def startup():
    app.state.pool = await asyncpg.create_pool(DATABASE_URL)

@app.on_event("shutdown")
async def shutdown():
    await app.state.pool.close()

# Models
class LoginRequest(BaseModel):
    password: str

class KPIResponse(BaseModel):
    bandwidth_mbps: float
    packets_per_sec: float
    total_flows: int
    active_alerts: int

class TrafficTimelineResponse(BaseModel):
    time: datetime
    mbps: float
    pps: float

class ProtocolResponse(BaseModel):
    protocol_name: str
    total_mbps: float
    percentage: float

class ConversationResponse(BaseModel):
    src_ip: str
    dst_ip: str
    protocol_name: str
    total_mbps: float
    total_pps: float

class TopTalkerResponse(BaseModel):
    src_ip: str
    total_mbps: float

class AnomalyResponse(BaseModel):
    src_ip: str
    reason: str
    severity: str

class InspectorResponse(BaseModel):
    timestamp: datetime
    peer_ip: str
    direction: str
    src_port: int
    dst_port: int
    protocol: str
    tcp_flags: str
    tos: int
    input_snmp: int
    output_snmp: int
    src_as: int
    dst_as: int

APP_MAP = {
    (6, 443): "HTTPS", (6, 80): "HTTP", (6, 22): "SSH",
    (17, 53): "DNS", (17, 123): "NTP", (6, 5432): "PostgreSQL"
}

def get_protocol_name(proto: int, port: int):
    if (proto, port) in APP_MAP:
        return APP_MAP[(proto, port)]
    if proto == 1:
        return "ICMP"
    if proto == 6:
        return "Other TCP"
    if proto == 17:
        return "Other UDP"
    return "Other"

def decode_tcp_flags(flags: int):
    f_str = []
    if flags & 0x02: f_str.append("SYN")
    if flags & 0x10: f_str.append("ACK")
    if flags & 0x01: f_str.append("FIN")
    if flags & 0x04: f_str.append("RST")
    if flags & 0x08: f_str.append("PSH")
    if flags & 0x20: f_str.append("URG")
    return f"[{'|'.join(f_str)}]" if f_str else "[NONE]"

@app.post("/api/auth/login")
async def login(req: LoginRequest):
    if req.password == SECRET_PASS:
        return {"token": "flowlens-valid-session-token"}
    raise HTTPException(status_code=401, detail="Invalid password")

@app.get("/api/analytics/kpis", response_model=KPIResponse, dependencies=[Depends(verify_token)])
async def get_kpis(range: str = Query("1h")):
    interval, dt, _, _ = get_time_params(range)
    
    query_stats = f"""
        SELECT 
            COALESCE(SUM(bytes), 0) as total_bytes,
            COALESCE(SUM(packets), 0) as total_packets,
            COUNT(*) as total_flows
        FROM flow_records
        WHERE timestamp >= NOW() - INTERVAL '{interval}'
    """
    
    query_anomalies = f"""
        WITH stats AS (
            SELECT src_ip, 
                   SUM(packets) as pkts, 
                   SUM(bytes) as byts, 
                   COUNT(DISTINCT dst_ip) as targets,
                   BIT_OR(CAST(tcp_flags AS INT)) as flags
            FROM flow_records
            WHERE timestamp >= NOW() - INTERVAL '{interval}'
            GROUP BY src_ip
        )
        SELECT COUNT(*) as alerts
        FROM stats
        WHERE (pkts > 100 AND byts / GREATEST(pkts, 1) <= 64 AND targets > 10)
           OR ((flags & 2) > 0 AND (flags & 16) = 0)
    """
    
    async with app.state.pool.acquire() as conn:
        stats = await conn.fetchrow(query_stats)
        alerts = await conn.fetchrow(query_anomalies)
        
        mbps = (stats["total_bytes"] * 8) / (1048576 * dt) if dt else 0
        pps = stats["total_packets"] / dt if dt else 0
        
        return KPIResponse(
            bandwidth_mbps=round(mbps, 2),
            packets_per_sec=round(pps, 2),
            total_flows=stats["total_flows"],
            active_alerts=alerts["alerts"]
        )

@app.get("/api/analytics/traffic", response_model=List[TrafficTimelineResponse], dependencies=[Depends(verify_token)])
async def get_traffic_over_time(range: str = Query("1h")):
    interval, dt_total, trunc_unit, dt_bucket = get_time_params(range)
    if trunc_unit == "5 minutes":
        query = f"""
            SELECT 
                TO_TIMESTAMP(FLOOR((EXTRACT('epoch' FROM timestamp) / 300)) * 300) AT TIME ZONE 'UTC' as time, 
                SUM(bytes) as total_bytes,
                SUM(packets) as total_packets
            FROM flow_records
            WHERE timestamp >= NOW() - INTERVAL '{interval}'
            GROUP BY time
            ORDER BY time ASC
        """
        dt_bucket = 300
    else:
        query = f"""
            SELECT DATE_TRUNC('{trunc_unit}', timestamp) as time, 
                   SUM(bytes) as total_bytes,
                   SUM(packets) as total_packets
            FROM flow_records
            WHERE timestamp >= NOW() - INTERVAL '{interval}'
            GROUP BY time
            ORDER BY time ASC
        """
        
    async with app.state.pool.acquire() as conn:
        records = await conn.fetch(query)
        results = []
        for r in records:
            mbps = (r["total_bytes"] * 8) / (1048576 * dt_bucket)
            pps = r["total_packets"] / dt_bucket
            results.append({
                "time": r["time"],
                "mbps": round(mbps, 2),
                "pps": round(pps, 2)
            })
        return results

@app.get("/api/analytics/protocols", response_model=List[ProtocolResponse], dependencies=[Depends(verify_token)])
async def get_protocols(range: str = Query("1h")):
    interval, dt, _, _ = get_time_params(range)
    query = f"""
        SELECT protocol, dst_port, SUM(bytes) as total_bytes
        FROM flow_records
        WHERE timestamp >= NOW() - INTERVAL '{interval}'
        GROUP BY protocol, dst_port
    """
    async with app.state.pool.acquire() as conn:
        records = await conn.fetch(query)
        
        protocol_bytes = {}
        total_bytes = 0
        for r in records:
            p_name = get_protocol_name(r["protocol"], r["dst_port"])
            protocol_bytes[p_name] = protocol_bytes.get(p_name, 0) + r["total_bytes"]
            total_bytes += r["total_bytes"]
            
        results = []
        for p_name, b in protocol_bytes.items():
            mbps = (b * 8) / (1048576 * dt)
            pct = (b / total_bytes * 100) if total_bytes > 0 else 0
            results.append(ProtocolResponse(
                protocol_name=p_name,
                total_mbps=round(mbps, 2),
                percentage=round(pct, 1)
            ))
        return sorted(results, key=lambda x: x.total_mbps, reverse=True)

@app.get("/api/analytics/conversations", response_model=List[ConversationResponse], dependencies=[Depends(verify_token)])
async def get_conversations(range: str = Query("1h")):
    interval, dt, _, _ = get_time_params(range)
    query = f"""
        SELECT src_ip, dst_ip, protocol, dst_port, 
               SUM(bytes) as total_bytes, SUM(packets) as total_packets
        FROM flow_records
        WHERE timestamp >= NOW() - INTERVAL '{interval}'
        GROUP BY src_ip, dst_ip, protocol, dst_port
        ORDER BY total_bytes DESC
        LIMIT 20
    """
    async with app.state.pool.acquire() as conn:
        records = await conn.fetch(query)
        results = []
        for r in records:
            mbps = (r["total_bytes"] * 8) / (1048576 * dt)
            pps = r["total_packets"] / dt
            p_name = get_protocol_name(r["protocol"], r["dst_port"])
            results.append(ConversationResponse(
                src_ip=r["src_ip"],
                dst_ip=r["dst_ip"],
                protocol_name=p_name,
                total_mbps=round(mbps, 2),
                total_pps=round(pps, 2)
            ))
        return results

@app.get("/api/analytics/top-talkers", response_model=List[TopTalkerResponse], dependencies=[Depends(verify_token)])
async def get_top_talkers(range: str = Query("1h")):
    interval, dt, _, _ = get_time_params(range)
    query = f"""
        SELECT src_ip, SUM(bytes) as total_bytes
        FROM flow_records
        WHERE timestamp >= NOW() - INTERVAL '{interval}'
        GROUP BY src_ip
        ORDER BY total_bytes DESC
        LIMIT 10
    """
    async with app.state.pool.acquire() as conn:
        records = await conn.fetch(query)
        results = []
        for r in records:
            mbps = (r["total_bytes"] * 8) / (1048576 * dt)
            results.append(TopTalkerResponse(
                src_ip=r["src_ip"],
                total_mbps=round(mbps, 2)
            ))
        return results

@app.get("/api/analytics/anomalies", response_model=List[AnomalyResponse], dependencies=[Depends(verify_token)])
async def get_anomalies(range: str = Query("1h")):
    interval, _, _, _ = get_time_params(range)
    
    query = f"""
        SELECT src_ip, 
               SUM(packets) as pkts, 
               SUM(bytes) as byts, 
               COUNT(DISTINCT dst_ip) as targets,
               BIT_OR(CAST(tcp_flags AS INT)) as flags
        FROM flow_records
        WHERE timestamp >= NOW() - INTERVAL '{interval}'
        GROUP BY src_ip
    """
    
    z_score_query = f"""
        WITH traffic_stats AS (
            SELECT src_ip, 
                   DATE_TRUNC('minute', timestamp) as time_window,
                   SUM(bytes) as window_bytes
            FROM flow_records
            WHERE timestamp >= NOW() - INTERVAL '{interval}'
            GROUP BY src_ip, time_window
        ),
        node_stats AS (
            SELECT src_ip,
                   AVG(window_bytes) as avg_bytes,
                   COALESCE(STDDEV(window_bytes), 0) as std_bytes
            FROM traffic_stats
            GROUP BY src_ip
        ),
        latest_traffic AS (
            SELECT src_ip, 
                   SUM(bytes) as current_bytes
            FROM flow_records
            WHERE timestamp >= NOW() - INTERVAL '1 minute'
            GROUP BY src_ip
        )
        SELECT l.src_ip, 
               CASE WHEN n.std_bytes > 0 THEN (l.current_bytes - n.avg_bytes) / n.std_bytes ELSE 0 END as z_score
        FROM latest_traffic l
        JOIN node_stats n ON l.src_ip = n.src_ip
        WHERE CASE WHEN n.std_bytes > 0 THEN (l.current_bytes - n.avg_bytes) / n.std_bytes ELSE 0 END > 2.0
    """
    
    results = []
    
    async with app.state.pool.acquire() as conn:
        records = await conn.fetch(query)
        for r in records:
            pkts = r["pkts"]
            byts = r["byts"]
            targets = r["targets"]
            flags = r["flags"] or 0
            
            if pkts > 100 and (byts / pkts) <= 64 and targets > 10:
                results.append(AnomalyResponse(
                    src_ip=r["src_ip"],
                    reason=f"Potential Port Scan (avg {round(byts/pkts, 1)} B/pkt to {targets} targets)",
                    severity="CRITICAL"
                ))
            
            if (flags & 0x02) > 0 and (flags & 0x10) == 0:
                results.append(AnomalyResponse(
                    src_ip=r["src_ip"],
                    reason="SYN Flood Threat (SYN without ACK)",
                    severity="CRITICAL"
                ))
                
        z_records = await conn.fetch(z_score_query)
        for r in z_records:
            if not any(x.src_ip == r["src_ip"] and "Traffic Spike" in x.reason for x in results):
                results.append(AnomalyResponse(
                    src_ip=r["src_ip"],
                    reason=f"Traffic Spike (Z-Score: {round(r['z_score'], 2)}σ)",
                    severity="WARNING"
                ))
                
    return results

@app.get("/api/analytics/inspector", response_model=List[InspectorResponse], dependencies=[Depends(verify_token)])
async def get_inspector(ip: str = Query(...), range: str = Query("1h")):
    interval, _, _, _ = get_time_params(range)
    query = f"""
        SELECT timestamp, src_ip, dst_ip, src_port, dst_port, protocol, tcp_flags, tos, input_snmp, output_snmp, src_as, dst_as
        FROM flow_records
        WHERE timestamp >= NOW() - INTERVAL '{interval}'
          AND (src_ip = $1 OR dst_ip = $1)
        ORDER BY timestamp DESC
        LIMIT 100
    """
    async with app.state.pool.acquire() as conn:
        records = await conn.fetch(query, ip)
        results = []
        for r in records:
            is_src = r["src_ip"] == ip
            direction = "EGRESS" if is_src else "INGRESS"
            peer_ip = r["dst_ip"] if is_src else r["src_ip"]
            
            results.append(InspectorResponse(
                timestamp=r["timestamp"],
                peer_ip=peer_ip,
                direction=direction,
                src_port=r["src_port"],
                dst_port=r["dst_port"],
                protocol=get_protocol_name(r["protocol"], r["dst_port"] if is_src else r["src_port"]),
                tcp_flags=decode_tcp_flags(r["tcp_flags"]),
                tos=r["tos"],
                input_snmp=r["input_snmp"],
                output_snmp=r["output_snmp"],
                src_as=r["src_as"],
                dst_as=r["dst_as"]
            ))
        return results
