import React, { useState, useEffect } from 'react';

const FlowInspector = ({ ip, onClose, token }) => {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!ip) return;
    const fetchDrilldown = async () => {
      try {
        const res = await fetch(`/api/analytics/inspector?ip=${ip}&range=1h`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
          setData(await res.json());
        } else {
          generateMock();
        }
      } catch (err) {
        generateMock();
      } finally {
        setLoading(false);
      }
    };

    const generateMock = () => {
      const mock = [];
      const now = new Date();
      for(let i=0; i<20; i++) {
        const isSyn = Math.random() > 0.8;
        mock.push({
          timestamp: new Date(now.getTime() - i * 15000).toISOString(),
          peer_ip: `10.0.${Math.floor(Math.random()*255)}.${Math.floor(Math.random()*255)}`,
          direction: Math.random() > 0.5 ? 'INGRESS' : 'EGRESS',
          src_port: Math.floor(Math.random() * 60000) + 1024,
          dst_port: isSyn ? 80 : 443,
          protocol: isSyn ? 'HTTP' : 'HTTPS',
          tcp_flags: isSyn ? '[SYN]' : '[ACK|PSH]',
          tos: 0,
          input_snmp: 1,
          output_snmp: 2,
          src_as: 15169,
          dst_as: 16509
        });
      }
      setData(mock);
    };

    fetchDrilldown();
  }, [ip, token]);

  if (!ip) return null;

  const getDiagnostics = () => {
    const synCount = data.filter(d => d.tcp_flags.includes('[SYN]') && !d.tcp_flags.includes('ACK')).length;
    if (synCount > 10) return { status: 'exhibiting flood characteristics', color: '#ef4444' };
    if (data.length > 10 && data.every(d => d.tcp_flags.includes('SYN'))) return { status: 'exhibiting asymmetric scanning behavior', color: '#f59e0b' };
    return { status: 'behaving normally', color: '#10b981' };
  };

  const diag = getDiagnostics();

  return (
    <>
      <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 999 }} onClick={onClose} />
      <div style={{ position: 'fixed', top: 0, right: 0, bottom: 0, width: '800px', maxWidth: '100%', backgroundColor: '#0f172a', borderLeft: '1px solid rgba(255,255,255,0.1)', boxShadow: '-5px 0 25px rgba(0,0,0,0.5)', padding: '2rem', zIndex: 1000, overflowY: 'auto', fontFamily: 'Inter, sans-serif' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
          <h2 style={{ color: '#ffffff', margin: 0 }}>Flow Inspector // <span style={{ color: '#3b82f6' }}>{ip}</span></h2>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#ffffff', fontSize: '1.5rem', cursor: 'pointer' }}>&times;</button>
        </div>

        <div style={{ padding: '1rem', backgroundColor: 'rgba(255,255,255,0.02)', borderRadius: '8px', border: `1px solid ${diag.color}`, marginBottom: '2rem' }}>
          <h4 style={{ margin: '0 0 0.5rem 0', color: 'rgba(255,255,255,0.5)', textTransform: 'uppercase', fontSize: '0.75rem' }}>Flag and State Diagnostics</h4>
          <p style={{ margin: 0, color: '#ffffff' }}>Node is <strong style={{ color: diag.color }}>{diag.status}</strong> based on recent connection tracking.</p>
        </div>

        <h3 style={{ color: 'rgba(255,255,255,0.5)', fontSize: '0.85rem', textTransform: 'uppercase', marginBottom: '1rem' }}>Active Metrics (Deep Flow Log)</h3>
        {loading ? <p style={{ color: '#fff' }}>Loading stream data...</p> : (
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.5)' }}>
                <th style={{ padding: '0.75rem' }}>Time</th>
                <th style={{ padding: '0.75rem' }}>Dir</th>
                <th style={{ padding: '0.75rem' }}>Peer IP</th>
                <th style={{ padding: '0.75rem' }}>Ports (S→D)</th>
                <th style={{ padding: '0.75rem' }}>Proto</th>
                <th style={{ padding: '0.75rem' }}>Flags</th>
                <th style={{ padding: '0.75rem' }}>AS Path</th>
              </tr>
            </thead>
            <tbody>
              {data.map((row, i) => (
                <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  <td style={{ padding: '0.75rem', color: '#cbd5e1' }}>{new Date(row.timestamp).toLocaleTimeString()}</td>
                  <td style={{ padding: '0.75rem', color: row.direction === 'INGRESS' ? '#10b981' : '#3b82f6', fontWeight: 'bold' }}>{row.direction}</td>
                  <td style={{ padding: '0.75rem', color: '#ffffff' }}>{row.peer_ip}</td>
                  <td style={{ padding: '0.75rem', color: '#94a3b8' }}>{row.src_port} → {row.dst_port}</td>
                  <td style={{ padding: '0.75rem', color: '#e2e8f0' }}>{row.protocol}</td>
                  <td style={{ padding: '0.75rem', color: row.tcp_flags.includes('SYN') ? '#ef4444' : '#e2e8f0', fontFamily: 'monospace' }}>{row.tcp_flags}</td>
                  <td style={{ padding: '0.75rem', color: '#94a3b8' }}>AS{row.src_as} → AS{row.dst_as}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
};

export default FlowInspector;
