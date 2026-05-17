import socket
import struct
import time
import random

COLLECTOR_IP = "127.0.0.1"
COLLECTOR_PORT = 2055

def ip_to_bytes(ip_str):
    return socket.inet_aton(ip_str)

def forge_netflow_v5_packet(exporter_uptime, sequence, records):
    # Header format string (24 bytes): !HHIIIIBBH
    header = struct.pack(
        "!HHIIIIBBH",
        5, len(records), exporter_uptime, int(time.time()), 0, sequence, 1, 7, 0
    )
    payload = header
    for rec in records:
        # Record format string (48 bytes): !4s4s4sHHIIIIHHBBBBHHBBH
        record_bytes = struct.pack(
            "!4s4s4sHHIIIIHHBBBBHHBBH",
            ip_to_bytes(rec["src"]), ip_to_bytes(rec["dst"]), ip_to_bytes("0.0.0.0"),
            1, 2, rec["packets"], rec["bytes"], exporter_uptime - 1000, exporter_uptime,
            rec["src_port"], rec["dst_port"], 0, rec["flags"], rec["proto"], 0, 0, 0, 0, 0, 0
        )
        payload += record_bytes
    return payload

def main():
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    print(f"🚀 Initializing multi-node telemetry simulator targeting {COLLECTOR_IP}:{COLLECTOR_PORT}...")
    seq, uptime = 0, 10000
    
    while True:
        uptime += 5000
        seq += 1
        records = [
            # Node A: Web Server (High traffic, standard ACK)
            {"src": "192.168.1.50", "dst": "8.8.8.8", "src_port": 443, "dst_port": 51234, 
             "packets": random.randint(15000, 25000), "bytes": random.randint(20000000, 45000000), "flags": 0x10, "proto": 6},
            # Node B: Database Server (Normal traffic)
            {"src": "10.0.0.52", "dst": "172.16.0.4", "src_port": 5432, "dst_port": 43210, 
             "packets": random.randint(8000, 12000), "bytes": random.randint(5000000, 15000000), "flags": 0x10, "proto": 6},
            # Node C: Compromised Host (SYN Flood: High packet count, tiny bytes, SYN flag only)
            {"src": "192.168.1.104", "dst": "10.0.0.5", "src_port": random.randint(49152, 65535), "dst_port": 80, 
             "packets": random.randint(85000, 110000), "bytes": random.randint(64, 128) * 100, "flags": 0x02, "proto": 6}
        ]
        sock.sendto(forge_netflow_v5_packet(uptime, seq, records), (COLLECTOR_IP, COLLECTOR_PORT))
        print(f"📡 Transmitted Flow Sequence #{seq} to verify analytics and anomaly rules.")
        time.sleep(5)

if __name__ == "__main__":
    main()
