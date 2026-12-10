import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCircle2, Clock, Plus, RefreshCw } from 'lucide-react';
import { completeTask, createTask, fetchTasks } from '../services/api.js';

function formatDue(iso) {
  if (!iso) return 'No due time';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function RemindersView() {
  const [filter, setFilter] = useState('pending');
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [title, setTitle] = useState('');
  const [dueLocal, setDueLocal] = useState('');
  const [saving, setSaving] = useState(false);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await fetchTasks({ status: filter, limit: 50 });
      setTasks(rows);
    } catch (err) {
      setError(err?.message || 'Unable to load reminders.');
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const handleAdd = async (e) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean || saving) return;
    setSaving(true);
    setError(null);
    try {
      const dueAt = dueLocal ? new Date(dueLocal).toISOString() : null;
      await createTask({ title: clean, dueAt });
      setTitle('');
      setDueLocal('');
      await loadTasks();
    } catch (err) {
      setError(err?.message || 'Failed to add reminder.');
    } finally {
      setSaving(false);
    }
  };

  const handleComplete = async (id) => {
    try {
      await completeTask(id);
      await loadTasks();
    } catch (err) {
      setError(err?.message || 'Failed to update reminder.');
    }
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-[#080708]">
      <div className="border-b border-[#2d1b21] px-5 py-4">
        <h2 className="m-0 text-base font-semibold text-[#f5eded]">Reminders</h2>
        <p className="m-0 mt-0.5 text-xs text-[#b89ea4]">
          Tasks, due dates, and spoken desktop alerts
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2d1b21] bg-[#100b0d] px-4 py-3 sm:px-5">
        <div className="flex items-center gap-1.5">
          {['pending', 'completed', 'all'].map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                filter === tab
                  ? 'border border-[#d04050]/40 bg-[#c03040]/18 text-[#f5eded]'
                  : 'border border-transparent text-[#b89ea4] hover:bg-[#1c1216] hover:text-[#f5eded]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={loadTasks}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#2d1b21] bg-[#140e10] px-2.5 py-1.5 text-xs text-[#b89ea4] transition-colors hover:text-[#f5eded]"
        >
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      <form
        onSubmit={handleAdd}
        className="flex flex-wrap items-center gap-2 border-b border-[#2d1b21] px-4 py-3 sm:px-5"
      >
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Add a reminder or task..."
          className="min-w-[180px] flex-1 rounded-lg border border-[#2d1b21] bg-[#140e10] px-3 py-2 text-sm text-[#f5eded] placeholder-[#84686f] focus:border-[#d04050]/50 focus:outline-none"
        />
        <input
          type="datetime-local"
          value={dueLocal}
          onChange={(e) => setDueLocal(e.target.value)}
          className="rounded-lg border border-[#2d1b21] bg-[#140e10] px-2.5 py-2 text-xs text-[#b89ea4] focus:border-[#d04050]/50 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!title.trim() || saving}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#c03040] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#d04050] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus size={14} />
          <span>Add</span>
        </button>
      </form>

      <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5">
        {error && (
          <div className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {error}
          </div>
        )}

        {loading && tasks.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#84686f]">Loading reminders...</p>
        ) : tasks.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <Bell size={28} className="mb-2 text-[#4c5b75]" />
            <p className="text-sm font-medium text-[#b89ea4]">No {filter} reminders</p>
            <p className="mt-1 text-xs text-[#84686f]">
              Say &ldquo;Remind me in 10 minutes to...&rdquo; or add one above.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {tasks.map((task) => {
              const isDone = task.status === 'completed';
              return (
                <div
                  key={task.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[#2d1b21] bg-[#140e10] px-3.5 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-sm font-medium ${
                        isDone ? 'text-[#84686f] line-through' : 'text-[#f5eded]'
                      }`}
                    >
                      {task.title}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#84686f]">
                      <span className="inline-flex items-center gap-1">
                        <Clock size={11} />
                        {formatDue(task.dueAt)}
                      </span>
                      {task.remindedAt && (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                          Notified
                        </span>
                      )}
                    </div>
                  </div>

                  {!isDone ? (
                    <button
                      type="button"
                      onClick={() => handleComplete(task.id)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#42262f] bg-[#1c1216] px-2.5 py-1.5 text-xs font-medium text-[#b89ea4] transition-colors hover:border-emerald-500/40 hover:bg-emerald-500/15 hover:text-emerald-300"
                    >
                      <CheckCircle2 size={13} />
                      <span>Done</span>
                    </button>
                  ) : (
                    <span className="text-[11px] font-medium text-emerald-400">Completed</span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
