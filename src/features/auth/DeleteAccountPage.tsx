import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';

export const DeleteAccountPage: React.FC = () => {
  const navigate = useNavigate();
  const { profile, deleteAccount } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  if (!profile) {
    navigate('/create-profile', { replace: true });
    return null;
  }

  const handleDownload = () => {
    const data = { profile, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'quadanon-export.json';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async () => {
    if (isDeleting) return;
    setError(null);
    setIsDeleting(true);
    try {
      await deleteAccount();
      navigate('/create-profile', { replace: true });
    } catch (deleteError) {
      console.error('Unable to permanently delete account.', deleteError);
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : 'Could not delete your account from the database. Please try again.'
      );
      setIsDeleting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <div className="mx-auto max-w-md px-4 pb-10 pt-8">
        <h1 className="text-3xl font-extrabold text-[var(--text)]">Delete account</h1>
        <p className="mt-4 text-sm text-[var(--muted)]">
          This permanently deletes{' '}
          <span className="font-bold text-[var(--text)]">@{profile.handle}</span> and all of your
          data from the Supabase database and this device. This action cannot be undone.
        </p>

        <div className="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm text-[var(--text)]">
          <div className="font-semibold">This will permanently remove:</div>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-[var(--muted)]">
            <li>Your profile, username (@{profile.handle}), and avatar</li>
            <li>All your Whispers, Stories, Quad posts, polls, comments, and reactions</li>
            <li>All your Shadow DM messages and conversations</li>
            <li>All your Radar issues, upvotes, Library uploads, and local device lock</li>
          </ul>
          <p className="mt-3 border-t border-[var(--border)] pt-3 text-xs text-[var(--muted)]">
            Anonymized weekly/monthly Radar board summaries are kept without your username or source
            and disappear automatically after 30 days.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownload}
          disabled={isDeleting}
          className="mt-6 w-full rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm font-semibold text-[var(--text)] disabled:opacity-50"
        >
          Download my data first
        </button>

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm text-danger"
          >
            {error}
          </p>
        )}

        <div className="mt-6 space-y-3">
          <button
            type="button"
            onClick={() => void handleDelete()}
            disabled={isDeleting}
            className="w-full rounded-full bg-[var(--accent-crimson)] px-4 py-3 text-sm font-bold text-white disabled:opacity-50"
          >
            {isDeleting ? 'Deleting account and data...' : 'Permanently delete account'}
          </button>
          <button
            type="button"
            onClick={() => navigate('/whispers', { replace: true })}
            disabled={isDeleting}
            className="w-full rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm font-semibold text-[var(--text)] disabled:opacity-50"
          >
            Keep my account
          </button>
        </div>
      </div>
    </div>
  );
};
