import { useEffect, useState, useCallback } from 'react';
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
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'All') params.set('status', statusFilter);

      const query = params.toString() ? `?${params.toString()}` : '';
      const data = await apiRequest(`/leads${query}`);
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
  }, [search, statusFilter, onLogout]);

  useEffect(() => {
    const timer = setTimeout(fetchLeads, 200); // light debounce while typing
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

  const overdueCount = leads.filter(isLeadOverdue).length;

  return (
    <div className="container">
      <header className="topbar">
        <div>
          <h1>Sales Leads</h1>
          <p className="subtitle">
            Signed in as <strong>{user.name}</strong> &middot; {leads.length} shown &middot;{' '}
            <span className={overdueCount > 0 ? 'text-danger' : ''}>
              {overdueCount} overdue
            </span>
          </p>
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

      <section className="card">
        <div className="controls">
          <input
            type="text"
            className="search-input"
            placeholder="Search leads by name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="All">All Statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {error && <div className="alert error">{error}</div>}

        {loading ? (
          <p className="empty-state">Loading leads...</p>
        ) : leads.length === 0 ? (
          <p className="empty-state">No leads match your current search/filter.</p>
        ) : (
          <div className="table-wrap">
            <table className="lead-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Contact</th>
                  <th>Status</th>
                  <th>Follow-up Date</th>
                </tr>
              </thead>
              <tbody>
                {leads.map((lead) => {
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
                        {lead.phone && <div>{lead.phone}</div>}
                      </td>
                      <td>
                        <span className={`badge status-${lead.status.toLowerCase()}`}>
                          {lead.status}
                        </span>
                      </td>
                      <td>{lead.follow_up_date || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="hint">Tip: Click any lead row to edit details or delete it.</p>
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