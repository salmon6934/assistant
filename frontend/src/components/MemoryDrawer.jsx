import { useEffect, useState } from 'react';
import { Brain, Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  createMemory,
  deleteMemory,
  fetchMemories,
  updateMemory,
} from '../services/api.js';

const CATEGORIES = [
  'general',
  'personal',
  'files',
  'app',
  'website',
  'preference',
  'profile',
  'project',
  'workflow',
];

export default function MemoryDrawer({ isOpen, onClose, inline = false }) {
  const [memories, setMemories] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [newKey, setNewKey] = useState('');
  const [newCategory, setNewCategory] = useState('general');
  const [newContent, setNewContent] = useState('');
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editKey, setEditKey] = useState('');
  const [editCategory, setEditCategory] = useState('general');
  const [editContent, setEditContent] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoading(true);
    setError(null);
    fetchMemories()
      .then((list) => {
        if (active) setMemories(list);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!newKey.trim() || !newContent.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      const created = await createMemory({
        key: newKey.trim(),
        category: newCategory,
        content: newContent.trim(),
      });
      setMemories((prev) => [created, ...prev]);
      setNewKey('');
      setNewContent('');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (mem) => {
    setEditingId(mem.id);
    setEditKey(mem.key);
    setEditCategory(mem.category || 'general');
    setEditContent(mem.content);
  };

  const handleSaveEdit = async (id) => {
    if (!editKey.trim() || !editContent.trim()) return;
    setError(null);
    try {
      const updated = await updateMemory(id, {
        key: editKey.trim(),
        category: editCategory,
        content: editContent.trim(),
      });
      setMemories((prev) => prev.map((m) => (m.id === id ? updated : m)));
      setEditingId(null);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (id) => {
    setError(null);
    try {
      await deleteMemory(id);
      setMemories((prev) => prev.filter((m) => m.id !== id));
    } catch (err) {
      setError(err.message);
    }
  };

  const panel = (
    <div
      className={
        inline
          ? 'flex flex-1 flex-col overflow-hidden bg-[#080708] text-[#f5eded]'
          : 'flex h-full w-full max-w-md flex-col border-l border-[#2d1b21] bg-[#080708] text-[#f5eded]'
      }
    >
      <header className="flex items-center justify-between border-b border-[#2d1b21] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <Brain size={18} className="text-[#e05a68]" aria-hidden="true" />
          <div>
            <h2 className="m-0 text-[15px] font-semibold">Personal Memory</h2>
            <p className="m-0 text-xs text-[#b89ea4]">
              Stored only when explicitly saved — separate from chat history
            </p>
          </div>
        </div>
        {!inline && (
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-[#b89ea4] hover:bg-[#1d1317] hover:text-[#f5eded]"
            aria-label="Close memory manager"
          >
            <X size={18} />
          </button>
        )}
      </header>

        <form onSubmit={handleCreate} className="border-b border-[#2d1b21] bg-[#140e10] p-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={newKey}
              onChange={(e) => setNewKey(e.target.value)}
              placeholder="Key (e.g. resume_location)"
              className="rounded-lg border border-[#2d1b21] bg-[#080708] px-3 py-1.5 text-sm text-[#f5eded] outline-none focus:border-[#d04050] sm:w-44"
              aria-label="Memory key"
            />
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              className="rounded-lg border border-[#2d1b21] bg-[#080708] px-2.5 py-1.5 text-xs capitalize text-[#f5eded] outline-none focus:border-[#d04050]"
              aria-label="Memory category"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="Content (what to remember...)"
              className="flex-1 rounded-lg border border-[#2d1b21] bg-[#080708] px-3 py-1.5 text-sm text-[#f5eded] outline-none focus:border-[#d04050]"
              aria-label="Memory content"
            />
            <button
              type="submit"
              disabled={!newKey.trim() || !newContent.trim() || saving}
              className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg bg-[#c03040] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#d04050] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Plus size={14} aria-hidden="true" />
              <span>Add</span>
            </button>
          </div>
        </form>

        <div className="flex-1 overflow-y-auto p-4">
          {error && (
            <div className="mb-3 rounded-lg border border-red-500/35 bg-red-500/12 px-3 py-2 text-xs text-red-200">
              {error}
            </div>
          )}

          {loading ? (
            <p className="text-sm text-[#b89ea4]">Loading memories...</p>
          ) : memories.length === 0 ? (
            <p className="text-sm text-[#b89ea4]">
              No personal memories saved yet. Add one above or ask the assistant to remember a
              preference.
            </p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
              {memories.map((mem) => (
                <li
                  key={mem.id}
                  className="rounded-xl border border-[#2d1b21] bg-[#140e10] p-3"
                >
                  {editingId === mem.id ? (
                    <div className="flex flex-col gap-2">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={editKey}
                          onChange={(e) => setEditKey(e.target.value)}
                          className="flex-1 rounded-md border border-[#472933] bg-[#080708] px-2.5 py-1 text-xs font-medium text-[#f5eded]"
                        />
                        <select
                          value={editCategory}
                          onChange={(e) => setEditCategory(e.target.value)}
                          className="rounded-md border border-[#472933] bg-[#080708] px-2 py-1 text-xs capitalize text-[#f5eded]"
                          aria-label="Edit memory category"
                        >
                          {CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                      <textarea
                        rows={2}
                        value={editContent}
                        onChange={(e) => setEditContent(e.target.value)}
                        className="resize-none rounded-md border border-[#472933] bg-[#080708] px-2.5 py-1 text-xs text-[#f5eded]"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="cursor-pointer rounded-md border border-[#2d1b21] px-2.5 py-1 text-xs text-[#b89ea4] hover:text-[#f5eded]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(mem.id)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-[#c03040] px-2.5 py-1 text-xs text-white hover:bg-[#d04050]"
                        >
                          <Check size={12} />
                          <span>Save</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-medium text-[#f08088]">
                            {mem.key}
                          </span>
                          <span className="rounded bg-[#1d1317] px-1.5 py-0.5 text-[10px] capitalize text-[#b89ea4]">
                            {mem.category}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(mem)}
                            className="cursor-pointer rounded p-1 text-[#b89ea4] hover:bg-[#1d1317] hover:text-[#f5eded]"
                            aria-label={`Edit memory ${mem.key}`}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(mem.id)}
                            className="cursor-pointer rounded p-1 text-[#b89ea4] hover:bg-red-500/15 hover:text-red-300"
                            aria-label={`Delete memory ${mem.key}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                      <p className="m-0 text-sm text-[#f5eded]">{mem.content}</p>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
  );

  if (inline) return panel;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/60"
      role="dialog"
      aria-modal="true"
      aria-label="Personal Memory Manager"
    >
      {panel}
    </div>
  );
}
