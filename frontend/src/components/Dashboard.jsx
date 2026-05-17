import React, { useState, useEffect } from 'react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer,
  LineChart, Line, PieChart, Pie, Cell, Legend
} from 'recharts';
import FlowInspector from './FlowInspector';

const API_BASE = '/api/analytics';
const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];

const formatMbps = (mbps) => {
  if (mbps >= 1000) return (mbps / 1000).toFixed(2) + ' Gbps';
  return mbps.toFixed(2) + ' Mbps';
};

const CustomTooltip = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    return (
      <div className="custom-tooltip" style={{ backgroundColor: 'var(--bg-color, #1e293b)', padding: '10px', border: '1px solid var(--border-color, #334155)', borderRadius: '4px', color: '#f8fafc' }}>
        <p className="custom-tooltip-label" style={{ margin: '0 0 5px 0', fontWeight: 'bold' }}>{label}</p>
        {payload.map((entry, index) => (
          <p key={`item-${index}`} style={{ color: entry.color, margin: 0 }}>
            {entry.name}: {entry.name.toLowerCase().includes('pps') ? entry.value.toFixed(0) + ' pps' : formatMbps(entry.value)}
          </p>
        ))}
      </div>
    );
  }
  return null;
};

const CustomYAxisTick = (props) => {
  const { x, y, payload, onClick } = props;
  return (
    <text x={x} y={y} dy={4} textAnchor="end" fill="#3b82f6" fontSize={12} style={{ cursor: 'pointer', textDecoration: 'underline' }} onClick={() => onClick(payload.value)}>
      {payload.value}
    </text>
  );
};

const Dashboard = ({ token, onLogout }) => {
  const [timeRange, setTimeRange] = useState('1h');
  const [kpis, setKpis] = useState({ bandwidth_mbps: 0, packets_per_sec: 0, total_flows: 0, active_alerts: 0 });
  const [timeline, setTimeline] = useState([]);
  const [protocols, setProtocols] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [topTalkers, setTopTalkers] = useState([]);
  const [anomalies, setAnomalies] = useState([]);
  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(0);
  const [inspectIp, setInspectIp] = useState(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const headers = { 'Authorization': `Bearer ${token}` };
        const [kpisRes, trafficRes, protocolsRes, convRes, talkersRes, anomaliesRes] = await Promise.all([
          fetch(`${API_BASE}/kpis?range=${timeRange}`, { headers }),
          fetch(`${API_BASE}/traffic?range=${timeRange}`, { headers }),
          fetch(`${API_BASE}/protocols?range=${timeRange}`, { headers }),
          fetch(`${API_BASE}/conversations?range=${timeRange}`, { headers }),
          fetch(`${API_BASE}/top-talkers?range=${timeRange}`, { headers }),
          fetch(`${API_BASE}/anomalies?range=${timeRange}`, { headers })
        ]);

        if (kpisRes.status === 401 || trafficRes.status === 401) {
          onLogout();
          return;
        }

        if (!kpisRes.ok || !trafficRes.ok || !protocolsRes.ok || !convRes.ok || !talkersRes.ok || !anomaliesRes.ok) {
          throw new Error('Failed to fetch telemetry data');
        }

        setKpis(await kpisRes.json());
        
        const trafficData = await trafficRes.json();
        setTimeline(trafficData.map(d => ({
          ...d,
          formattedTime: new Date(d.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        })));
        
        setProtocols(await protocolsRes.json());
        setConversations(await convRes.json());
        setTopTalkers(await talkersRes.json());
        setAnomalies(await anomaliesRes.json());
        
        setError(null);
      } catch (err) {
        console.error("Error fetching data:", err);
        setError("Error fetching telemetry data. Is the backend running?");
        generateMockData();
      } finally {
        setLoading(false);
      }
    };

    const generateMockData = () => {
      setKpis({
        bandwidth_mbps: 1450.5,
        packets_per_sec: 125000,
        total_flows: 4520,
        active_alerts: 2
      });

      const mockTimeline = [];
      const now = new Date();
      for (let i = 60; i >= 0; i -= 5) {
        const t = new Date(now.getTime() - i * 60000);
        mockTimeline.push({
          formattedTime: t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          mbps: Math.floor(Math.random() * 800) + 200,
          pps: Math.floor(Math.random() * 80000) + 20000
        });
      }
      setTimeline(mockTimeline);

      setProtocols([
        { protocol_name: 'HTTPS', total_mbps: 850, percentage: 65 },
        { protocol_name: 'HTTP', total_mbps: 200, percentage: 15 },
        { protocol_name: 'DNS', total_mbps: 50, percentage: 5 },
        { protocol_name: 'SSH', total_mbps: 100, percentage: 10 },
        { protocol_name: 'Other', total_mbps: 50, percentage: 5 },
      ]);

      setConversations([
        { src_ip: '192.168.1.104', dst_ip: '10.0.0.5', protocol_name: 'HTTPS', total_mbps: 450, total_pps: 20000 },
        { src_ip: '10.0.0.52', dst_ip: '172.16.0.4', protocol_name: 'PostgreSQL', total_mbps: 320, total_pps: 15000 },
        { src_ip: '192.168.1.50', dst_ip: '8.8.8.8', protocol_name: 'DNS', total_mbps: 15, total_pps: 5000 },
        { src_ip: '172.16.0.4', dst_ip: '10.0.0.2', protocol_name: 'SSH', total_mbps: 150, total_pps: 2000 },
        { src_ip: '192.168.1.200', dst_ip: '1.1.1.1', protocol_name: 'HTTPS', total_mbps: 80, total_pps: 10000 },
        { src_ip: '192.168.1.10', dst_ip: '8.8.4.4', protocol_name: 'DNS', total_mbps: 12, total_pps: 4000 },
      ]);

      setTopTalkers([
        { src_ip: '192.168.1.104', total_mbps: 465 },
        { src_ip: '10.0.0.52', total_mbps: 320 },
        { src_ip: '172.16.0.4', total_mbps: 150 },
        { src_ip: '192.168.1.200', total_mbps: 80 },
        { src_ip: '192.168.1.50', total_mbps: 15 },
      ]);
      
      setAnomalies([
        { src_ip: '192.168.1.104', reason: 'SYN Flood Threat (SYN without ACK)', severity: 'CRITICAL' },
        { src_ip: '10.0.0.52', reason: 'Traffic Spike (Z-Score: 4.2σ)', severity: 'WARNING' }
      ]);
    };

    fetchData();
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  }, [timeRange]);

  const pagedConversations = conversations.slice(page * 5, (page + 1) * 5);

  return (
    <div className="dashboard-container" style={{ padding: '2rem', color: '#f8fafc', backgroundColor: '#0f172a', minHeight: '100vh', fontFamily: 'Inter, sans-serif' }}>
      <FlowInspector ip={inspectIp} onClose={() => setInspectIp(null)} token={token} />
      {/* Global Control Strip */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem', paddingBottom: '1rem', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 'bold', color: '#ffffff' }}>FlowLens // Live Network Telemetry Engine</h1>
          {error && (
            <div style={{ display: 'flex', alignItems: 'center', padding: '0.25rem 0.75rem', backgroundColor: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: '999px', fontSize: '0.75rem', fontWeight: 'bold', color: '#ef4444' }}>
              <span style={{ marginRight: '0.35rem', animation: 'pulse 2s infinite' }}>●</span> Mock Data Active
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          {['15m', '1h', '6h', '24h'].map(t => (
            <button 
              key={t}
              onClick={() => { setTimeRange(t); setPage(0); }}
              style={{
                padding: '0.4rem 0.8rem',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: '4px',
                backgroundColor: timeRange === t ? '#3b82f6' : 'transparent',
                color: timeRange === t ? '#ffffff' : 'rgba(255,255,255,0.5)',
                cursor: 'pointer',
                fontWeight: '600',
                fontSize: '0.85rem',
                transition: 'all 0.2s'
              }}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Matrix */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '2rem' }}>
        {[
          { label: 'Bandwidth', value: formatMbps(kpis.bandwidth_mbps), color: '#3b82f6' },
          { label: 'Pkts/Sec', value: kpis.packets_per_sec.toLocaleString(), color: '#10b981' },
          { label: 'Flows', value: kpis.total_flows.toLocaleString(), color: '#8b5cf6' },
          { label: 'Alerts', value: kpis.active_alerts, color: kpis.active_alerts > 0 ? '#ef4444' : '#6b7280' }
        ].map((kpi, i) => (
          <div key={i} style={{ padding: '1.5rem', backgroundColor: '#1e293b', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)', borderTop: `3px solid ${kpi.color}` }}>
            <p style={{ margin: '0 0 0.5rem 0', fontSize: '0.75rem', color: 'rgba(255,255,255,0.5)', textTransform: 'uppercase', fontWeight: '600', letterSpacing: '0.05em' }}>{kpi.label}</p>
            <h2 style={{ margin: 0, fontSize: '1.75rem', color: '#ffffff', fontWeight: 'bold' }}>{kpi.value}</h2>
          </div>
        ))}
      </div>

      {/* Anomalies Alert Area */}
      {anomalies.length > 0 && (
        <div style={{ marginBottom: '2rem', padding: '1.25rem', backgroundColor: 'rgba(239, 68, 68, 0.05)', borderRadius: '8px', border: '1px solid rgba(239, 68, 68, 0.2)' }}>
          <h3 style={{ margin: '0 0 1rem 0', color: '#ef4444', fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>⚠️ Active Security Threats</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1rem' }}>
            {anomalies.map((a, i) => (
              <div key={i} style={{ padding: '1rem', backgroundColor: '#0f172a', borderRadius: '6px', borderLeft: `3px solid ${a.severity === 'CRITICAL' ? '#ef4444' : '#f59e0b'}`, border: '1px solid rgba(255,255,255,0.05)' }}>
                <strong style={{ cursor: 'pointer', textDecoration: 'underline', color: '#3b82f6', fontSize: '0.9rem' }} onClick={() => setInspectIp(a.src_ip)}>{a.src_ip}</strong>
                <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.85rem', color: 'rgba(255,255,255,0.8)' }}>{a.reason}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Charts Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2rem', marginBottom: '2rem' }}>
        
        {/* Timeline Chart */}
        <div style={{ backgroundColor: '#1e293b', padding: '1.5rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)', gridColumn: '1 / -1' }}>
          <h3 style={{ margin: '0 0 1.5rem 0', color: 'rgba(255,255,255,0.5)', fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Throughput Timeline</h3>
          <div style={{ height: '300px' }}>
            {loading && timeline.length === 0 ? <div className="skeleton" style={{ height: '100%', backgroundColor: '#334155', borderRadius: '4px', animation: 'pulse 2s infinite' }}></div> : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={timeline} margin={{ top: 10, right: 30, left: 30, bottom: 5 }}>
                  <CartesianGrid stroke="rgba(255,255,255,0.04)" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="formattedTime" tick={{ fill: 'rgba(255,255,255,0.5)', fontSize: 12 }} stroke="rgba(255,255,255,0.1)" tickMargin={10} />
                  <YAxis yAxisId="left" tick={{ fill: 'rgba(255,255,255,0.5)', fontSize: 12 }} stroke="rgba(255,255,255,0.1)" tickFormatter={formatMbps} width={80} tickMargin={10} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fill: 'rgba(255,255,255,0.5)', fontSize: 12 }} stroke="rgba(255,255,255,0.1)" tickFormatter={(v) => v.toLocaleString()} width={80} tickMargin={10} />
                  <RechartsTooltip content={<CustomTooltip />} cursor={{ stroke: 'rgba(255,255,255,0.1)' }} />
                  <Legend wrapperStyle={{ fontSize: '0.85rem', color: 'rgba(255,255,255,0.7)' }} />
                  <Line yAxisId="left" type="monotone" dataKey="mbps" name="Mbps" stroke="#3b82f6" strokeWidth={2} dot={false} activeDot={{ r: 6, fill: '#3b82f6', stroke: '#0f172a', strokeWidth: 2 }} />
                  <Line yAxisId="right" type="monotone" dataKey="pps" name="pps" stroke="#10b981" strokeWidth={2} strokeDasharray="4 4" dot={false} activeDot={{ r: 6, fill: '#10b981', stroke: '#0f172a', strokeWidth: 2 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Protocol Donut */}
        <div style={{ backgroundColor: '#1e293b', padding: '1.5rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
          <h3 style={{ margin: '0 0 1.5rem 0', color: 'rgba(255,255,255,0.5)', fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Protocol Breakdown</h3>
          <div style={{ height: '300px' }}>
            {loading && protocols.length === 0 ? <div className="skeleton" style={{ height: '100%', backgroundColor: '#334155', borderRadius: '4px' }}></div> : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={protocols}
                    dataKey="percentage"
                    nameKey="protocol_name"
                    cx="40%"
                    cy="50%"
                    innerRadius={75}
                    outerRadius={105}
                    paddingAngle={3}
                    stroke="none"
                  >
                    {protocols.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <RechartsTooltip formatter={(value) => `${value.toFixed(1)}%`} contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', color: '#fff', borderRadius: '6px' }} itemStyle={{ color: '#fff' }} />
                  <Legend 
                    layout="vertical" 
                    verticalAlign="middle" 
                    align="right" 
                    wrapperStyle={{ fontSize: '0.85rem', color: 'rgba(255,255,255,0.8)' }}
                    formatter={(value, entry) => <span style={{ color: 'rgba(255,255,255,0.8)' }}>{value} <span style={{ opacity: 0.5, marginLeft: '4px' }}>{entry.payload.percentage.toFixed(1)}%</span></span>}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Top Talkers */}
        <div style={{ backgroundColor: '#1e293b', padding: '1.5rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
          <h3 style={{ margin: '0 0 1.5rem 0', color: 'rgba(255,255,255,0.5)', fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Top Talkers</h3>
          <div style={{ height: '300px' }}>
            {loading && topTalkers.length === 0 ? <div className="skeleton" style={{ height: '100%', backgroundColor: '#334155', borderRadius: '4px' }}></div> : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topTalkers} layout="vertical" margin={{ top: 5, right: 30, left: 40, bottom: 5 }}>
                  <CartesianGrid stroke="rgba(255,255,255,0.04)" strokeDasharray="3 3" horizontal={true} vertical={false} />
                  <XAxis type="number" tickFormatter={(val) => formatMbps(val)} tick={{ fill: 'rgba(255,255,255,0.5)', fontSize: 12 }} stroke="rgba(255,255,255,0.1)" tickMargin={10} />
                  <YAxis type="category" dataKey="src_ip" tick={<CustomYAxisTick onClick={setInspectIp} />} width={110} tickMargin={10} />
                  <RechartsTooltip content={<CustomTooltip />} cursor={{fill: 'rgba(255,255,255,0.02)'}} />
                  <Bar dataKey="total_mbps" name="Mbps" fill="#3b82f6" radius={[0, 4, 4, 0]} barSize={24} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Conversations Grid */}
        <div style={{ backgroundColor: '#1e293b', padding: '1.5rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)', gridColumn: '1 / -1' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
            <h3 style={{ margin: 0, color: 'rgba(255,255,255,0.5)', fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Active Network Conversations</h3>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button disabled={page === 0} onClick={() => setPage(p => p - 1)} style={{ padding: '0.35rem 0.75rem', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '4px', backgroundColor: 'transparent', color: '#ffffff', cursor: page === 0 ? 'not-allowed' : 'pointer', opacity: page === 0 ? 0.3 : 1, fontSize: '0.8rem' }}>Prev</button>
              <button disabled={(page + 1) * 5 >= conversations.length} onClick={() => setPage(p => p + 1)} style={{ padding: '0.35rem 0.75rem', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '4px', backgroundColor: 'transparent', color: '#ffffff', cursor: (page + 1) * 5 >= conversations.length ? 'not-allowed' : 'pointer', opacity: (page + 1) * 5 >= conversations.length ? 0.3 : 1, fontSize: '0.8rem' }}>Next</button>
            </div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ backgroundColor: 'rgba(255,255,255,0.02)', borderBottom: '2px solid rgba(255,255,255,0.08)' }}>
                  <th style={{ padding: '1rem', color: 'rgba(255,255,255,0.5)', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: '600' }}>Source</th>
                  <th style={{ padding: '1rem', color: 'rgba(255,255,255,0.5)', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: '600' }}>Destination</th>
                  <th style={{ padding: '1rem', color: 'rgba(255,255,255,0.5)', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: '600' }}>Protocol</th>
                  <th style={{ padding: '1rem', color: 'rgba(255,255,255,0.5)', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: '600' }}>Throughput</th>
                  <th style={{ padding: '1rem', color: 'rgba(255,255,255,0.5)', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: '600' }}>Rate</th>
                </tr>
              </thead>
              <tbody>
                {pagedConversations.map((c, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                    <td style={{ padding: '1rem', color: '#ffffff', fontSize: '0.9rem' }}><span style={{ cursor: 'pointer', textDecoration: 'underline', color: '#3b82f6' }} onClick={() => setInspectIp(c.src_ip)}>{c.src_ip}</span></td>
                    <td style={{ padding: '1rem', color: '#ffffff', fontSize: '0.9rem' }}><span style={{ cursor: 'pointer', textDecoration: 'underline', color: '#3b82f6' }} onClick={() => setInspectIp(c.dst_ip)}>{c.dst_ip}</span></td>
                    <td style={{ padding: '1rem' }}><span style={{ color: 'rgba(255,255,255,0.8)', fontSize: '0.85rem' }}>{c.protocol_name}</span></td>
                    <td style={{ padding: '1rem', fontWeight: 'bold', color: '#ffffff', fontSize: '0.9rem' }}>{formatMbps(c.total_mbps)}</td>
                    <td style={{ padding: '1rem', color: 'rgba(255,255,255,0.6)', fontSize: '0.9rem' }}>{c.total_pps.toLocaleString()} <span style={{ fontSize: '0.8em', opacity: 0.7 }}>pps</span></td>
                  </tr>
                ))}
                {pagedConversations.length === 0 && (
                  <tr><td colSpan="5" style={{ padding: '2rem', textAlign: 'center', color: 'rgba(255,255,255,0.5)' }}>No active conversations found in this time range.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

      </div>
    </div>
  );
};

export default Dashboard;
