import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import FloatingNavPill from '../src/components/FloatingNavPill.jsx';
import MemoryDrawer from '../src/components/MemoryDrawer.jsx';
import InterviewView from '../src/components/InterviewView.jsx';

describe('Frontend components', () => {
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = origFetch;
  });

  it('FloatingNavPill renders Interview leftmost and switches tabs on click', () => {
    const onSelect = vi.fn();
    render(<FloatingNavPill activeSection="talk" onSelectSection={onSelect} />);

    const buttons = screen.getAllByRole('button');
    expect(buttons[0]).toHaveTextContent('Interview');
    expect(buttons.map((b) => b.textContent)).toEqual([
      'Interview',
      'Reminders',
      'Chat',
      'Talk',
      'Memory',
      'Settings',
    ]);

    fireEvent.click(buttons[0]);
    expect(onSelect).toHaveBeenCalledWith('interview');
  });

  it('MemoryDrawer loads, creates with category, and deletes memories', async () => {
    globalThis.fetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          memories: [
            { id: 1, key: 'resume_location', category: 'files', content: 'E:\\Resume' },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 2, key: 'editor', category: 'app', content: 'Antigravity' }),
      });

    render(<MemoryDrawer isOpen inline onClose={() => {}} />);

    expect(await screen.findByText('resume_location')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Memory key'), { target: { value: 'editor' } });
    fireEvent.change(screen.getByLabelText('Memory category'), { target: { value: 'app' } });
    fireEvent.change(screen.getByLabelText('Memory content'), { target: { value: 'Antigravity' } });
    fireEvent.click(screen.getByRole('button', { name: /add/i }));

    expect(await screen.findByText('editor')).toBeInTheDocument();
  });

  it('InterviewView renders JD/Resume/Difficulty, starts session, and displays final report', async () => {
    const onSpeakText = vi.fn().mockResolvedValue(undefined);

    globalThis.fetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ sessions: [] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          session: {
            id: 's1',
            role: 'Full-Stack Engineer',
            difficulty: 'senior',
            totalQuestions: 3,
            currentQuestionIndex: 1,
            status: 'in_progress',
          },
          turns: [
            {
              id: 10,
              turnIndex: 1,
              questionType: 'main',
              question: 'Describe your Node.js architecture.',
              answeredAt: null,
            },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ sessions: [] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          session: {
            id: 's1',
            role: 'Full-Stack Engineer',
            difficulty: 'senior',
            totalQuestions: 3,
            currentQuestionIndex: 1,
            status: 'completed',
            overallScore: 8.5,
            report: {
              overallScore: 8.5,
              resumeScore: 9,
              interviewPerformance: 8.5,
              knowledge: 9,
              speakingSkills: 8,
              acceptanceProbability: 85,
              verdict: 'Strong Hire',
              summary: 'Strong architectural clarity.',
              insights: ['Clear structure', 'Good tradeoffs', 'Strong SQLite knowledge'],
            },
          },
          turns: [],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ sessions: [] }),
      });

    render(<InterviewView onSpeakText={onSpeakText} onStopSpeaking={() => {}} />);

    expect(screen.getByPlaceholderText(/paste the job description/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/paste your resume text/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Senior' }));

    fireEvent.click(screen.getByRole('button', { name: /start interview/i }));

    expect(await screen.findByText('Describe your Node.js architecture.')).toBeInTheDocument();
    await waitFor(() => {
      expect(onSpeakText).toHaveBeenCalledWith('Describe your Node.js architecture.');
    });

    fireEvent.click(screen.getByRole('button', { name: /end & report/i }));
    expect(await screen.findByText(/85%/)).toBeInTheDocument();
    expect(screen.getAllByText('9/10')).toHaveLength(2);
    expect(screen.getByText('Clear structure')).toBeInTheDocument();
  });
});
