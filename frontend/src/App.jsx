import React, { useState, useEffect, useCallback } from 'react';

// Live Dashboard component for the Scalable Notification Engine
export default function NotificationDashboard() {
  const [payload, setPayload] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);
  const [stats, setStats] = useState({ pending: 0, processing: 0, completed: 0, failed: 0 });
  const [logs, setLogs] = useState([]);
  const [autoPoll, setAutoPoll] = useState(true);

  const API_BASE_URL = 'http://localhost:5000/api';

  // Fetch status logs and aggregated metrics
  const fetchDashboardData = useCallback(async () => {
    try {
      // 1. Fetch Aggregated Metrics
      const statsResponse = await fetch(`${API_BASE_URL}/notifications/stats`);
      if (statsResponse.ok) {
        const statsData = await statsResponse.json();
        setStats(statsData);
      }

      // 2. Fetch Latest 100 Logs
      const logsResponse = await fetch(`${API_BASE_URL}/notifications/status`);
      if (logsResponse.ok) {
        const logsData = await logsResponse.json();
        setLogs(logsData);
      }
    } catch (err) {
      console.warn('Dashboard fetch warning (Is API server running?):', err.message);
    }
  }, [API_BASE_URL]);

  // Set up auto polling every 1.5 seconds when active
  useEffect(() => {
    fetchDashboardData();
    if (!autoPoll) return;

    const interval = setInterval(fetchDashboardData, 1500);
    return () => clearInterval(interval);
  }, [autoPoll, fetchDashboardData]);

  // Pre-fill textarea with beautiful production-ready mock data
  const loadMockPayload = () => {
    const mockData = {
      notifications: [
        { email: "alice.johnson@mailtrap.io", subject: "Welcome to DevOps Portal", body: "Hi Alice, your developer account is now active. Explore our CLI guidelines." },
        { email: "bob.smith@mailtrap.io", subject: "Database Backup Completed", body: "System notification: The hourly replication backup completed successfully in 143ms." },
        { email: "charlie.brown@mailtrap.io", subject: "Security Warning: New Device", body: "We detected a login attempt from Chrome on Linux (IP: 198.51.100.42). Was this you?" },
        { email: "diana.prince@mailtrap.io", subject: "Invoice Paid #INV-9023", body: "Thank you for your payment of $49.00. Your monthly subscription has been renewed." },
        { email: "ethan.hunt@mailtrap.io", subject: "Mission Critical Alert", body: "Alert: CPU threshold on node-04 has exceeded 92% for 5 consecutive minutes." },
        { email: "fiona.gallagher@mailtrap.io", subject: "Weekly Performance Digest", body: "Here is your weekly summary. Your response times averaged 42ms (down 12%)." }
      ]
    };
    setPayload(JSON.stringify(mockData, null, 2));
    setError(null);
    setMessage(null);
  };

  // Submit bulk notifications to Express Producer
  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(false);
    setError(null);
    setMessage(null);

    let parsedPayload;
    try {
      parsedPayload = JSON.parse(payload);
      if (!parsedPayload.notifications || !Array.isArray(parsedPayload.notifications)) {
        throw new Error('JSON must contain a "notifications" array root.');
      }
    } catch (parseErr) {
      setError(`Invalid JSON Payload: ${parseErr.message}`);
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch(`${API_BASE_URL}/notifications/bulk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsedPayload),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Server error occurred while queuing.');
      }

      setMessage(`Success! Queued ${data.count} notifications into Redis queue.`);
      fetchDashboardData();
    } catch (submitErr) {
      setError(submitErr.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Reset database logs and redis queue
  const handleReset = async () => {
    if (!window.confirm('Are you sure you want to clear MongoDB log records and drain the Redis queue?')) return;
    try {
      const response = await fetch(`${API_BASE_URL}/notifications/reset`, { method: 'POST' });
      if (response.ok) {
        setMessage('Database logs and Redis Queue successfully cleared.');
        fetchDashboardData();
      } else {
        throw new Error('Failed to reset system.');
      }
    } catch (err) {
      setError(err.message);
    }
  };

  // Calculate percentages for the live progress bar
  const totalJobs = stats.pending + stats.processing + stats.completed + stats.failed;
  const processedPercent = totalJobs > 0 
    ? Math.round(((stats.completed + stats.failed) / totalJobs) * 100) 
    : 0;

  return (
    <div style={styles.container}>
      {/* Header Bar */}
      <header style={styles.header}>
        <div>
          <h1 style={styles.title}>Scalable Notification Engine</h1>
          <p style={styles.subtitle}>Redis Queue (BullMQ) & MongoDB Real-Time Dashboard</p>
        </div>
        <div style={styles.connectionStatus}>
          <span style={styles.statusPulse(autoPoll)}></span>
          <span style={{ color: '#94a3b8', fontSize: '14px' }}>
            {autoPoll ? 'Auto-polling Active' : 'Polling Suspended'}
          </span>
        </div>
      </header>

      {/* Stats Counter Section */}
      <section style={styles.statsGrid}>
        <div style={{ ...styles.card, borderTop: '4px solid #f59e0b' }}>
          <div style={styles.cardLabel}>Pending (In Redis)</div>
          <div style={{ ...styles.cardValue, color: '#f59e0b' }}>{stats.pending}</div>
        </div>
        <div style={{ ...styles.card, borderTop: '4px solid #3b82f6' }}>
          <div style={styles.cardLabel}>Processing</div>
          <div style={{ ...styles.cardValue, color: '#3b82f6' }}>{stats.processing}</div>
        </div>
        <div style={{ ...styles.card, borderTop: '4px solid #10b981' }}>
          <div style={styles.cardLabel}>Completed</div>
          <div style={{ ...styles.cardValue, color: '#10b981' }}>{stats.completed}</div>
        </div>
        <div style={{ ...styles.card, borderTop: '4px solid #ef4444' }}>
          <div style={styles.cardLabel}>Failed</div>
          <div style={{ ...styles.cardValue, color: '#ef4444' }}>{stats.failed}</div>
        </div>
      </section>

      {/* Progress Bar */}
      {totalJobs > 0 && (
        <div style={styles.progressContainer}>
          <div style={styles.progressBarWrapper}>
            <div style={styles.progressBarFill(processedPercent)}></div>
          </div>
          <div style={styles.progressText}>
            <span>Queue Progress: {processedPercent}% ({stats.completed + stats.failed} of {totalJobs} completed)</span>
            <span>Rate Limit: Max 5 emails/sec</span>
          </div>
        </div>
      )}

      {/* Main Panel splitting Editor and Live logs */}
      <main style={styles.mainLayout}>
        {/* Editor Form */}
        <section style={styles.sectionCard}>
          <div style={styles.sectionHeader}>
            <h2 style={styles.sectionTitle}>Bulk Notification Producer</h2>
            <div style={styles.actionButtons}>
              <button onClick={loadMockPayload} style={styles.btnSecondary}>
                Load Demo Payload
              </button>
              <button onClick={handleReset} style={styles.btnDanger}>
                Reset All Logs
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} style={styles.form}>
            <textarea
              style={styles.textarea}
              placeholder='Paste JSON payload containing notifications here...'
              value={payload}
              onChange={(e) => setPayload(e.target.value)}
              rows={12}
            />

            {error && <div style={styles.errorAlert}>{error}</div>}
            {message && <div style={styles.successAlert}>{message}</div>}

            <div style={styles.formActions}>
              <button
                type='submit'
                disabled={isSubmitting || !payload.trim()}
                style={styles.btnPrimary(isSubmitting || !payload.trim())}
              >
                {isSubmitting ? 'Queuing Jobs...' : 'Queue Dispatch Batch'}
              </button>
              <label style={styles.checkboxLabel}>
                <input
                  type="checkbox"
                  checked={autoPoll}
                  onChange={(e) => setAutoPoll(e.target.checked)}
                  style={styles.checkbox}
                />
                Live Dashboard Updates
              </label>
            </div>
          </form>
        </section>

        {/* Live Status Audits */}
        <section style={{ ...styles.sectionCard, flex: 1.2 }}>
          <h2 style={styles.sectionTitle}>Live DB Status Audits (Latest 100)</h2>
          <div style={styles.tableContainer}>
            {logs.length === 0 ? (
              <div style={styles.emptyState}>No log traces found. Deploy notifications above to test queue throughput.</div>
            ) : (
              <table style={styles.table}>
                <thead>
                  <tr style={styles.theadRow}>
                    <th style={styles.th}>Recipient Email</th>
                    <th style={styles.th}>Subject</th>
                    <th style={styles.th}>Status</th>
                    <th style={styles.th}>Attempts</th>
                    <th style={styles.th}>Last Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log._id} style={styles.tr}>
                      <td style={styles.tdEmail}>{log.recipientEmail}</td>
                      <td style={styles.tdSubject}>{log.subject}</td>
                      <td style={styles.td}>
                        <span style={styles.badge(log.status)}>
                          {log.status.toUpperCase()}
                        </span>
                        {log.status === 'failed' && log.errorDetails && (
                          <div style={styles.errorText} title={log.errorDetails}>
                            {log.errorDetails.substring(0, 40)}...
                          </div>
                        )}
                      </td>
                      <td style={styles.tdCenter}>{log.attempts}</td>
                      <td style={styles.tdTime}>
                        {new Date(log.updatedAt).toLocaleTimeString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

// Styling Object with Modern Dark Glassmorphism Design Theme
const styles = {
  container: {
    fontFamily: '"Outfit", "Inter", -apple-system, BlinkMacSystemFont, sans-serif',
    backgroundColor: '#0b0f19',
    color: '#e2e8f0',
    minHeight: '100vh',
    padding: '24px',
    boxSizing: 'border-box',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottom: '1px solid #1e293b',
    paddingBottom: '20px',
    marginBottom: '28px',
  },
  title: {
    fontSize: '28px',
    fontWeight: '700',
    margin: 0,
    background: 'linear-gradient(to right, #60a5fa, #34d399)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
  },
  subtitle: {
    margin: '4px 0 0 0',
    color: '#94a3b8',
    fontSize: '14px',
  },
  connectionStatus: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    backgroundColor: '#111827',
    padding: '8px 16px',
    borderRadius: '20px',
    border: '1px solid #1e293b',
  },
  statusPulse: (active) => ({
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    backgroundColor: active ? '#10b981' : '#f59e0b',
    display: 'inline-block',
    boxShadow: active ? '0 0 8px #10b981' : '0 0 8px #f59e0b',
  }),
  statsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: '20px',
    marginBottom: '24px',
  },
  card: {
    backgroundColor: '#111827',
    borderRadius: '12px',
    padding: '20px',
    border: '1px solid #1e293b',
    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
  },
  cardLabel: {
    color: '#94a3b8',
    fontSize: '12px',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    fontWeight: '600',
  },
  cardValue: {
    fontSize: '36px',
    fontWeight: '800',
    marginTop: '8px',
  },
  progressContainer: {
    backgroundColor: '#111827',
    border: '1px solid #1e293b',
    borderRadius: '12px',
    padding: '16px 20px',
    marginBottom: '24px',
  },
  progressBarWrapper: {
    width: '100%',
    height: '8px',
    backgroundColor: '#1f2937',
    borderRadius: '4px',
    overflow: 'hidden',
  },
  progressBarFill: (percent) => ({
    width: `${percent}%`,
    height: '100%',
    backgroundColor: '#10b981',
    transition: 'width 0.4s ease-out',
    background: 'linear-gradient(to right, #3b82f6, #10b981)',
  }),
  progressText: {
    display: 'flex',
    justifyContent: 'space-between',
    fontSize: '13px',
    color: '#94a3b8',
    marginTop: '8px',
  },
  mainLayout: {
    display: 'flex',
    gap: '24px',
    flexWrap: 'wrap',
  },
  sectionCard: {
    flex: '1 1 450px',
    backgroundColor: '#111827',
    borderRadius: '12px',
    border: '1px solid #1e293b',
    padding: '24px',
    display: 'flex',
    flexDirection: 'column',
    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
  },
  sectionHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '16px',
    flexWrap: 'wrap',
    gap: '12px',
  },
  sectionTitle: {
    fontSize: '18px',
    fontWeight: '600',
    margin: 0,
    color: '#f8fafc',
  },
  actionButtons: {
    display: 'flex',
    gap: '8px',
  },
  btnPrimary: (disabled) => ({
    backgroundColor: disabled ? '#1e293b' : '#3b82f6',
    color: disabled ? '#64748b' : '#ffffff',
    border: 'none',
    padding: '10px 20px',
    borderRadius: '8px',
    fontWeight: '600',
    cursor: disabled ? 'not-allowed' : 'pointer',
    transition: 'background-color 0.2s',
  }),
  btnSecondary: {
    backgroundColor: '#1f2937',
    color: '#e2e8f0',
    border: '1px solid #374151',
    padding: '6px 12px',
    borderRadius: '6px',
    fontSize: '13px',
    fontWeight: '500',
    cursor: 'pointer',
    transition: 'background-color 0.2s',
  },
  btnDanger: {
    backgroundColor: '#1c1917',
    color: '#f87171',
    border: '1px solid #ef444430',
    padding: '6px 12px',
    borderRadius: '6px',
    fontSize: '13px',
    fontWeight: '500',
    cursor: 'pointer',
    transition: 'background-color 0.2s',
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  textarea: {
    backgroundColor: '#0b0f19',
    color: '#f8fafc',
    border: '1px solid #374151',
    borderRadius: '8px',
    padding: '12px',
    fontFamily: '"Fira Code", monospace',
    fontSize: '13px',
    outline: 'none',
    resize: 'vertical',
  },
  formActions: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  checkboxLabel: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    fontSize: '14px',
    color: '#94a3b8',
    cursor: 'pointer',
  },
  checkbox: {
    cursor: 'pointer',
  },
  errorAlert: {
    backgroundColor: '#f8717115',
    border: '1px solid #ef444450',
    borderRadius: '8px',
    color: '#f87171',
    padding: '12px',
    fontSize: '14px',
  },
  successAlert: {
    backgroundColor: '#34d39915',
    border: '1px solid #10b98150',
    borderRadius: '8px',
    color: '#34d399',
    padding: '12px',
    fontSize: '14px',
  },
  tableContainer: {
    overflowX: 'auto',
    marginTop: '16px',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    textAlign: 'left',
    fontSize: '13px',
  },
  theadRow: {
    borderBottom: '2px solid #1e293b',
  },
  th: {
    padding: '10px 12px',
    color: '#94a3b8',
    fontWeight: '600',
    textTransform: 'uppercase',
    fontSize: '11px',
    letterSpacing: '0.05em',
  },
  tr: {
    borderBottom: '1px solid #1e293b',
    '&:hover': {
      backgroundColor: '#1e293b50',
    },
  },
  td: {
    padding: '12px',
  },
  tdEmail: {
    padding: '12px',
    fontWeight: '500',
    color: '#f1f5f9',
  },
  tdSubject: {
    padding: '12px',
    color: '#cbd5e1',
  },
  tdCenter: {
    padding: '12px',
    textAlign: 'center',
    fontWeight: '500',
  },
  tdTime: {
    padding: '12px',
    color: '#64748b',
  },
  emptyState: {
    textAlign: 'center',
    padding: '40px 0',
    color: '#64748b',
    fontSize: '14px',
  },
  badge: (status) => {
    let bg = '#1f2937';
    let text = '#94a3b8';
    if (status === 'pending') { bg = '#f59e0b15'; text = '#f59e0b'; }
    else if (status === 'processing') { bg = '#3b82f615'; text = '#3b82f6'; }
    else if (status === 'completed') { bg = '#10b98115'; text = '#10b981'; }
    else if (status === 'failed') { bg = '#ef444415'; text = '#ef4444'; }
    return {
      backgroundColor: bg,
      color: text,
      padding: '4px 8px',
      borderRadius: '4px',
      fontWeight: '700',
      fontSize: '10px',
      letterSpacing: '0.05em',
      display: 'inline-block',
    };
  },
  errorText: {
    fontSize: '11px',
    color: '#f87171',
    marginTop: '4px',
    cursor: 'help',
  },
};
