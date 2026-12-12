import { useEffect, useState, useCallback, useMemo } from 'react';
import { apiRequest } from '../api';
import { STATUSES, isLeadOverdue } from '../utils/leadUtils';
import LeadModal from './LeadModal';

export default function Dashboard({ user, onLogout }) {
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  // modalState: null (closed), { mode: 'create' }, or { mode: 'edit', lead }
  const [modalState, setModalState] = useState(null);

  const fetchLeads = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/leads');
      setLeads(data);
    } catch (err) {
      if (err.status === 401) {
        onLogout();
        return;
      }
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [onLogout]);

  useEffect(() => {
    const timer = setTimeout(fetchLeads, 0);
    return () => clearTimeout(timer);
  }, [fetchLeads]);

  async function handleSaveLead(payload) {
    if (modalState?.mode === 'edit') {
      await apiRequest(`/leads/${modalState.lead.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
    } else {
      await apiRequest('/leads', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }
    await fetchLeads();
  }

  async function handleDeleteLead(id) {
    await apiRequest(`/leads/${id}`, { method: 'DELETE' });
    await fetchLeads();
  }

  const statusCounts = useMemo(
    () => Object.fromEntries(STATUSES.map((status) => [status, leads.filter((lead) => lead.status === status).length])),
    [leads]
  );
  const overdueCount = useMemo(() => leads.filter(isLeadOverdue).length, [leads]);
  const visibleLeads = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return leads.filter((lead) => {
      const matchesSearch = !normalizedSearch || lead.name.toLowerCase().includes(normalizedSearch);
      const matchesStatus = statusFilter === 'All' || lead.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [leads, search, statusFilter]);

  return (
    <div className="container">
      <header className="topbar">
        <div className="topbar-brand">
          <div className="brand-mark" aria-hidden="true">S</div>
          <div>
            <p className="eyebrow">SALES WORKSPACE</p>
            <h1>Lead dashboard</h1>
            <p className="subtitle">Welcome back, <strong>{user.name}</strong></p>
          </div>
        </div>

        <div className="topbar-actions">
          <button className="btn primary" onClick={() => setModalState({ mode: 'create' })}>
            + Add Lead
          </button>
          <button className="btn secondary" onClick={onLogout}>
            Logout
          </button>
        </div>
      </header>

      <section className="dashboard-intro">
        <div>
          <p className="eyebrow">OVERVIEW</p>
          <h2>Your pipeline at a glance</h2>
          <p className="section-description">Track every opportunity and keep your next follow-up on schedule.</p>
        </div>
        <div className={`follow-up-summary ${overdueCount > 0 ? 'has-overdue' : ''}`}>
          <span className="follow-up-dot" aria-hidden="true" />
          <span><strong>{overdueCount}</strong> overdue follow-up{overdueCount === 1 ? '' : 's'}</span>
        </div>
      </section>

      <section className="stats-grid" aria-label="Lead counts by status">
        <button
          type="button"
          className={`stat-card stat-total ${statusFilter === 'All' ? 'is-selected' : ''}`}
          onClick={() => setStatusFilter('All')}
          aria-pressed={statusFilter === 'All'}
        >
          <span className="stat-label">Total leads</span>
          <span className="stat-value">{leads.length}</span>
          <span className="stat-detail">Across your pipeline</span>
        </button>
        {STATUSES.map((status) => (
          <button
            type="button"
            key={status}
            className={`stat-card stat-${status.toLowerCase()} ${statusFilter === status ? 'is-selected' : ''}`}
            onClick={() => setStatusFilter(statusFilter === status ? 'All' : status)}
            aria-pressed={statusFilter === status}
          >
            <span className="stat-label">{status}</span>
            <span className="stat-value">{statusCounts[status]}</span>
            <span className="stat-detail">View {status.toLowerCase()} leads</span>
          </button>
        ))}
      </section>

      <section className="card leads-card">
        <div className="leads-heading">
          <div>
            <h2>All leads</h2>
            <p className="section-description">
              Showing {visibleLeads.length} of {leads.length} lead{leads.length === 1 ? '' : 's'}
            </p>
          </div>
          <div className="controls">
            <label className="search-wrap">
              <span className="search-icon" aria-hidden="true">⌕</span>
              <input
                type="search"
                className="search-input"
                placeholder="Search by name..."
                aria-label="Search leads by name"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>

            <label className="filter-label">
              <span className="sr-only">Filter by status</span>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="All">All statuses</option>
                {STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        {error && <div className="alert error">{error}</div>}

        {loading ? (
          <p className="empty-state">Loading your leads...</p>
        ) : leads.length === 0 ? (
          <div className="empty-state">
            <p>No leads yet. Add your first lead to get started.</p>
            <button className="btn primary" onClick={() => setModalState({ mode: 'create' })}>
              + Add your first lead
            </button>
          </div>
        ) : visibleLeads.length === 0 ? (
          <p className="empty-state">No leads match your current search or filter.</p>
        ) : (
          <div className="table-wrap">
            <table className="lead-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Contact</th>
                  <th>Status</th>
                  <th>Follow-up Date</th>
                  <th><span className="sr-only">Lead actions</span></th>
                </tr>
              </thead>
              <tbody>
                {visibleLeads.map((lead) => {
                  const overdue = isLeadOverdue(lead);
                  return (
                    <tr
                      key={lead.id}
                      className={`clickable-row ${overdue ? 'row-overdue' : ''}`}
                      onClick={() => setModalState({ mode: 'edit', lead })}
                      title="Click to edit or delete"
                    >
                      <td>
                        <strong>{lead.name}</strong>
                        {overdue && <span className="badge overdue">Overdue</span>}
                      </td>
                      <td>
                        {lead.email && <div>{lead.email}</div>}
                        {lead.phone && <div className="contact-phone">{lead.phone}</div>}
                      </td>
                      <td>
                        <span className={`badge status-${lead.status.toLowerCase()}`}>
                          {lead.status}
                        </span>
                      </td>
                      <td>{lead.follow_up_date || '—'}</td>
                      <td className="lead-actions">
                        <button
                          type="button"
                          className="btn manage-btn"
                          onClick={(event) => {
                            event.stopPropagation();
                            setModalState({ mode: 'edit', lead });
                          }}
                          aria-label={`Manage ${lead.name}`}
                        >
                          Manage
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="hint">Select a lead or use Manage to update its details or delete it.</p>
          </div>
        )}
      </section>

      {modalState && (
        <LeadModal
          lead={modalState.mode === 'edit' ? modalState.lead : null}
          onClose={() => setModalState(null)}
          onSave={handleSaveLead}
          onDelete={handleDeleteLead}
        />
      )}
    </div>
  );
}