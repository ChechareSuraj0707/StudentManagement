import { useCallback, useEffect, useMemo, useState } from 'react'
import Swal from 'sweetalert2'
import './App.css'

const API_ROOT = import.meta.env.VITE_API_URL ?? ''

async function apiJson(path, options = {}) {
  const res = await fetch(`${API_ROOT}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  })
  const text = await res.text()
  let body = null
  if (text) {
    try {
      body = JSON.parse(text)
    } catch {
      body = { error: text }
    }
  }
  if (!res.ok) {
    const msg = body?.error || res.statusText || 'Request failed'
    const err = new Error(msg)
    err.status = res.status
    err.body = body
    throw err
  }
  return body
}

function newLocalKey() {
  return globalThis.crypto?.randomUUID?.() ?? `k-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

const TrashIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="18"
    height="18"
    fill="currentColor"
    viewBox="0 0 16 16"
    aria-hidden="true"
  >
    <path d="M5.5 5.5A.5.5 0 0 1 6 6v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5zm2.5 0a.5.5 0 0 1 .5.5v6a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5zm3 .5a.5.5 0 0 0-1 0v6a.5.5 0 0 0 1 0V6z" />
    <path
      fillRule="evenodd"
      d="M14.5 3a1 1 0 0 1-1 1H13v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4h-.5a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1H6a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1h3.5a1 1 0 0 1 1 1v1zM4.118 4 4 4.059V13a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V4.059L11.882 4H4.118zM2.5 3V2h11v1h-11z"
    />
  </svg>
)

const PencilIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M12.146.146a.5.5 0 0 1 .708 0l3 3a.5.5 0 0 1 0 .708l-10 10a.5.5 0 0 1-.168.11l-5 2a.5.5 0 0 1-.65-.65l2-5a.5.5 0 0 1 .11-.168l10-10zM11.207 2.5 13.5 4.793 14.793 3.5 12.5 1.207 11.207 2.5zm1.586 3L10.5 3.207 4 9.707V10h.5a.5.5 0 0 1 .5.5v.5h.5a.5.5 0 0 1 .5.5v.5h.293l6.5-6.5zm-9.761 5.175-.106.106-1.528 3.821 3.821-1.528.106-.106A.5.5 0 0 1 5 12.5V12h-.5a.5.5 0 0 1-.5-.5V11h-.5a.5.5 0 0 1-.468-.325z" />
  </svg>
)

function emptyForm() {
  return {
    name: '',
    email: '',
    age: '',
    parent_id: '',
    marks: [],
  }
}

export default function App() {
  const [students, setStudents] = useState([])
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    totalCount: 0,
    totalPages: 1,
  })
  const [search, setSearch] = useState('')
  const [searchDebounced, setSearchDebounced] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [modalOpen, setModalOpen] = useState(false)
  const [modalMode, setModalMode] = useState('create')
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(emptyForm())
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setSearchDebounced(search.trim()), 350)
    return () => clearTimeout(t)
  }, [search])

  const loadStudents = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const q = new URLSearchParams({
        page: String(pagination.page),
        limit: String(pagination.limit),
      })
      if (searchDebounced) q.set('search', searchDebounced)
      const res = await apiJson(`/api/students?${q.toString()}`)
      setStudents(res.data || [])
      setPagination((p) => ({ ...p, ...res.pagination }))
    } catch (e) {
      setError(e.message || 'Failed to load students')
    } finally {
      setLoading(false)
    }
  }, [pagination.page, pagination.limit, searchDebounced])

  useEffect(() => {
    loadStudents()
  }, [loadStudents])

  const pageNumbers = useMemo(() => {
    const { page, totalPages } = pagination
    const windowSize = 5
    const half = Math.floor(windowSize / 2)
    let start = Math.max(1, page - half)
    let end = Math.min(totalPages, start + windowSize - 1)
    start = Math.max(1, end - windowSize + 1)
    const nums = []
    for (let i = start; i <= end; i += 1) nums.push(i)
    return nums
  }, [pagination])

  function openCreate() {
    setModalMode('create')
    setEditingId(null)
    setForm(emptyForm())
    setModalOpen(true)
  }

  async function openEdit(studentRow) {
    setModalMode('edit')
    setEditingId(studentRow.id)
    setModalOpen(true)
    setSaving(true)
    try {
      const s = await apiJson(`/api/students/${studentRow.id}`)
      setForm({
        name: s.name || '',
        email: s.email || '',
        age: String(s.age ?? ''),
        parent_id: s.parent_id != null ? String(s.parent_id) : '',
        marks: (s.marks || []).map((m) => ({
          localKey: newLocalKey(),
          subject: m.subject,
          score: String(m.score),
        })),
      })
    } catch (e) {
      setModalOpen(false)
      await Swal.fire({
        icon: 'error',
        title: 'Could not load student',
        text: e.message,
      })
    } finally {
      setSaving(false)
    }
  }

  function closeModal() {
    if (saving) return
    setModalOpen(false)
  }

  function updateField(key, value) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  function addMarkRow() {
    setForm((f) => ({
      ...f,
      marks: [...f.marks, { localKey: newLocalKey(), subject: '', score: '' }],
    }))
  }

  function updateMarkRow(localKey, patch) {
    setForm((f) => ({
      ...f,
      marks: f.marks.map((m) => (m.localKey === localKey ? { ...m, ...patch } : m)),
    }))
  }

  function removeMarkRow(localKey) {
    setForm((f) => ({ ...f, marks: f.marks.filter((m) => m.localKey !== localKey) }))
  }

  async function submitForm(e) {
    e.preventDefault()
    const name = form.name.trim()
    const email = form.email.trim()
    const age = parseInt(String(form.age), 10)
    let parent_id = null
    if (form.parent_id !== '' && form.parent_id != null) {
      const p = parseInt(String(form.parent_id).trim(), 10)
      if (!Number.isNaN(p) && p >= 1) parent_id = p
    }

    if (!name || !email || Number.isNaN(age)) {
      await Swal.fire({ icon: 'warning', title: 'Missing fields', text: 'Name, email, and age are required.' })
      return
    }

    if (modalMode === 'edit' && parent_id != null && parent_id === editingId) {
      await Swal.fire({
        icon: 'info',
        title: 'Invalid parent',
        text: "Parent Id cannot be this student's own Id. Clear the field or enter a different student's Id from the table.",
      })
      return
    }

    const marksPayload = []
    for (const m of form.marks) {
      const subj = (m.subject || '').trim()
      if (!subj && !String(m.score).trim()) continue
      if (!subj) {
        await Swal.fire({ icon: 'warning', title: 'Invalid mark', text: 'Each mark needs a subject.' })
        return
      }
      const sc = Number(m.score)
      if (Number.isNaN(sc)) {
        await Swal.fire({ icon: 'warning', title: 'Invalid mark', text: `Score for "${subj}" must be a number.` })
        return
      }
      marksPayload.push({ subject: subj, score: sc })
    }

    const body = {
      name,
      email,
      age,
      parent_id,
      marks: marksPayload,
    }

    setSaving(true)
    try {
      if (modalMode === 'create') {
        await apiJson('/api/students', { method: 'POST', body: JSON.stringify(body) })
        await Swal.fire({
          icon: 'success',
          title: 'Student created',
          timer: 1800,
          showConfirmButton: false,
        })
        setModalOpen(false)
        setPagination((p) => ({ ...p, page: 1 }))
        await loadStudents()
      } else {
        await apiJson(`/api/students/${editingId}`, { method: 'PUT', body: JSON.stringify(body) })
        await Swal.fire({
          icon: 'success',
          title: 'Student updated',
          timer: 1800,
          showConfirmButton: false,
        })
        setModalOpen(false)
        await loadStudents()
      }
    } catch (err) {
      await Swal.fire({
        icon: 'error',
        title: modalMode === 'create' ? 'Create failed' : 'Update failed',
        text: err.message,
      })
    } finally {
      setSaving(false)
    }
  }

  async function confirmDelete(studentRow) {
    const result = await Swal.fire({
      icon: 'warning',
      title: 'Are you sure?',
      html: 'If you delete this student then this action cannot be undone.',
      showCancelButton: true,
      confirmButtonText: 'Yes, delete it!',
      cancelButtonText: 'Cancel',
      confirmButtonColor: '#0d6efd',
      cancelButtonColor: '#dc3545',
      focusCancel: true,
    })
    if (!result.isConfirmed) return
    try {
      const res = await fetch(`${API_ROOT}/api/students/${studentRow.id}`, { method: 'DELETE' })
      if (!res.ok) {
        let msg = 'Could not delete student.'
        try {
          const b = await res.json()
          if (b?.error) msg = b.error
        } catch {
          /* ignore */
        }
        await Swal.fire({ icon: 'error', title: 'Delete failed', text: msg })
        return
      }
      await Swal.fire({
        icon: 'success',
        title: 'Deleted',
        timer: 1600,
        showConfirmButton: false,
      })
      await loadStudents()
    } catch {
      await Swal.fire({ icon: 'error', title: 'Delete failed', text: 'Network error.' })
    }
  }

  return (
    <div className="container py-4 page-shell">
      <div className="card card-shadow border-0">
        <div className="card-body">
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
            <h1 className="h4 mb-0">All Students</h1>
            <button type="button" className="btn btn-success" onClick={openCreate}>
              Add New Student
            </button>
          </div>

          <div className="row g-2 align-items-center mb-3">
            <div className="col-sm-6 col-md-4">
              <input
                type="search"
                className="form-control"
                placeholder="Search by name or email"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setPagination((p) => ({ ...p, page: 1 }))
                }}
                aria-label="Search students"
              />
            </div>
            <div className="col-sm-6 col-md-4 ms-md-auto text-sm-end">
              {error ? <span className="text-danger small">{error}</span> : null}
            </div>
          </div>

          <div className="table-responsive">
            <table className="table table-bordered table-hover align-middle mb-0 bg-white">
              <thead className="table-light">
                <tr>
                  <th style={{ width: '72px' }}>Id</th>
                  <th>Student Name</th>
                  <th>Email</th>
                  <th style={{ width: '88px' }}>Age</th>
                  <th style={{ width: '120px' }} className="text-center">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={5} className="text-center text-muted py-4">
                      Loading…
                    </td>
                  </tr>
                ) : students.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center text-muted py-4">
                      No students found.
                    </td>
                  </tr>
                ) : (
                  students.map((s) => (
                    <tr key={s.id}>
                      <td>{s.id}</td>
                      <td>{s.name}</td>
                      <td>{s.email}</td>
                      <td>{s.age}</td>
                      <td className="text-center table-actions">
                        <button
                          type="button"
                          className="text-primary me-1"
                          title="Edit"
                          onClick={() => openEdit(s)}
                        >
                          <PencilIcon />
                        </button>
                        <button
                          type="button"
                          className="text-danger"
                          title="Delete"
                          onClick={() => confirmDelete(s)}
                        >
                          <TrashIcon />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mt-3 pagination-wrap">
            <div className="d-flex align-items-center gap-2">
              <span className="small text-muted">Show</span>
              <select
                className="form-select form-select-sm"
                style={{ width: '88px' }}
                value={pagination.limit}
                onChange={(e) => {
                  const limit = parseInt(e.target.value, 10)
                  setPagination((p) => ({ ...p, limit, page: 1 }))
                }}
                aria-label="Rows per page"
              >
                {[5, 10, 25, 50].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              <span className="small text-muted">entries</span>
            </div>

            <div className="btn-group" role="group" aria-label="Pagination">
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm"
                disabled={pagination.page <= 1}
                onClick={() => setPagination((p) => ({ ...p, page: 1 }))}
              >
                First
              </button>
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm"
                disabled={pagination.page <= 1}
                onClick={() => setPagination((p) => ({ ...p, page: Math.max(1, p.page - 1) }))}
              >
                Previous
              </button>
              {pageNumbers.map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`btn btn-sm ${n === pagination.page ? 'btn-primary' : 'btn-outline-secondary'}`}
                  onClick={() => setPagination((p) => ({ ...p, page: n }))}
                >
                  {n}
                </button>
              ))}
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() =>
                  setPagination((p) => ({ ...p, page: Math.min(p.totalPages, p.page + 1) }))
                }
              >
                Next
              </button>
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPagination((p) => ({ ...p, page: p.totalPages }))}
              >
                Last
              </button>
            </div>
          </div>
        </div>
      </div>

      {modalOpen ? (
        <div className="modal fade show d-block" tabIndex="-1" role="dialog" aria-modal="true">
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <form onSubmit={submitForm}>
                <div className="modal-header">
                  <h2 className="modal-title h5">
                    {modalMode === 'create' ? 'Add New Student' : 'Edit Student'}
                  </h2>
                  <button type="button" className="btn-close" aria-label="Close" onClick={closeModal} />
                </div>
                <div className="modal-body">
                  {modalMode === 'edit' && saving && !form.name ? (
                    <p className="text-muted mb-0">Loading student…</p>
                  ) : (
                    <>
                      <div className="mb-3">
                        <label className="form-label">
                          Student Name<span className="text-danger">*</span>
                        </label>
                        <input
                          className="form-control"
                          placeholder="Enter Student Name"
                          value={form.name}
                          onChange={(e) => updateField('name', e.target.value)}
                          required
                        />
                      </div>
                      <div className="mb-3">
                        <label className="form-label">
                          Student Email<span className="text-danger">*</span>
                        </label>
                        <input
                          type="email"
                          className="form-control"
                          placeholder="Enter Student Email"
                          value={form.email}
                          onChange={(e) => updateField('email', e.target.value)}
                          required
                        />
                      </div>
                      <div className="mb-3">
                        <label className="form-label">
                          Student Age<span className="text-danger">*</span>
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={149}
                          className="form-control"
                          placeholder="Enter Age"
                          value={form.age}
                          onChange={(e) => updateField('age', e.target.value)}
                          required
                        />
                      </div>
                      <div className="mb-3">
                        <label className="form-label">Student Parent Id</label>
                        <input
                          type="number"
                          min={1}
                          className="form-control"
                          placeholder="Leave blank unless linking to an existing student"
                          value={form.parent_id}
                          onChange={(e) => updateField('parent_id', e.target.value)}
                        />
                        <div className="form-text">
                          Optional. Use another student&apos;s <strong>Id</strong> from the table (must already exist).
                          Leave empty for no parent.
                          {modalMode === 'edit' ? (
                            <span className="d-block mt-1">
                              When editing, do <strong>not</strong> put this student&apos;s own Id here—that is not allowed.
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="border rounded p-3 bg-light">
                        <div className="d-flex justify-content-between align-items-center mb-2">
                          <span className="fw-semibold small">Marks (optional)</span>
                          <button type="button" className="btn btn-sm btn-outline-primary" onClick={addMarkRow}>
                            Add mark
                          </button>
                        </div>
                        {form.marks.length === 0 ? (
                          <p className="text-muted small mb-0">No marks added.</p>
                        ) : (
                          form.marks.map((m) => (
                            <div key={m.localKey} className="row g-2 align-items-end mb-2">
                              <div className="col-6">
                                <label className="form-label small mb-1">Subject</label>
                                <input
                                  className="form-control form-control-sm"
                                  value={m.subject}
                                  onChange={(e) => updateMarkRow(m.localKey, { subject: e.target.value })}
                                />
                              </div>
                              <div className="col-4">
                                <label className="form-label small mb-1">Score</label>
                                <input
                                  className="form-control form-control-sm"
                                  value={m.score}
                                  onChange={(e) => updateMarkRow(m.localKey, { score: e.target.value })}
                                />
                              </div>
                              <div className="col-2 text-end">
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-danger"
                                  onClick={() => removeMarkRow(m.localKey)}
                                >
                                  ✕
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </>
                  )}
                </div>
                <div className="modal-footer justify-content-center border-0 pt-0">
                  <button type="submit" className="btn btn-success px-5" disabled={saving}>
                    {saving ? 'Submitting…' : 'Submit'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      ) : null}

      {modalOpen ? <div className="modal-backdrop fade show" aria-hidden="true" /> : null}
    </div>
  )
}
