import React, { useCallback, useEffect, useState } from 'react';
import { Resource, ResourceCategory } from '../../types';
import { useAuth } from '../auth/AuthContext';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { fetchProfilesMap } from '../../lib/profiles';
import { EmptyState } from '../../components/EmptyState';
import { Modal } from '../../components/Modal';
import { ExamCountdownBar } from '../../components/ExamCountdownBar';
import { formatFileSize, generateId } from '../../lib/utils';
import { playHapticSound } from '../../utils/sound';
import {
  BookOpen,
  Search,
  Plus,
  Download,
  ThumbsUp,
  FileText,
  ShieldCheck,
  Check,
  Flag,
  RefreshCw,
} from 'lucide-react';

const CATEGORIES: ResourceCategory[] = [
  'Past Papers',
  'Lecture Notes',
  'Lab Reports',
  'Revision Guides',
];

export const LibraryCatalog: React.FC = () => {
  const { profile, campus } = useAuth();
  const [resources, setResources] = useState<Resource[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // Modals
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [previewResource, setPreviewResource] = useState<Resource | null>(null);
  const [takedownResource, setTakedownResource] = useState<Resource | null>(null);
  const [takedownReason, setTakedownReason] = useState('');
  const [takedownEmail, setTakedownEmail] = useState('');
  const [takedownSuccess, setTakedownSuccess] = useState(false);

  // Upload Form
  const [courseCode, setCourseCode] = useState('');
  const [faculty, setFaculty] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ResourceCategory>('Lecture Notes');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [copyrightConsent, setCopyrightConsent] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const loadResources = useCallback(async () => {
    if (!isSupabaseConfigured || !profile) return;
    setIsLoading(true);
    try {
      const [resResult, votesResult] = await Promise.all([
        supabase
          .from('resources')
          .select(
            'id, university_id, uploader_id, course_code, faculty, title, description, category, file_url, file_size_bytes, mime_type, page_count, is_approved, created_at, upvotes_count, downloads_count, is_hidden_pending_review'
          )
          .eq('is_hidden_pending_review', false)
          .order('created_at', { ascending: false })
          .limit(150),
        supabase.from('resource_votes').select('resource_id').eq('user_id', profile.id),
      ]);

      if (resResult.error || !resResult.data) return;

      const votedSet = new Set((votesResult.data || []).map((v) => v.resource_id));
      const uploaderIds = resResult.data.map((r) => r.uploader_id);
      const profilesMap = await fetchProfilesMap(uploaderIds);

      const mapped: Resource[] = resResult.data.map((row) => ({
        id: row.id,
        universityId: row.university_id,
        universityName: campus.name,
        uploaderId: row.uploader_id,
        uploaderHandle: profilesMap[row.uploader_id]?.handle || 'CampusPeer',
        courseCode: row.course_code,
        faculty: row.faculty,
        title: row.title,
        description: row.description || '',
        category: row.category,
        fileUrl: row.file_url,
        fileSizeBytes: row.file_size_bytes,
        mimeType: row.mime_type,
        pageCount: row.page_count || 1,
        downloadCount: row.downloads_count || 0,
        votesCount: row.upvotes_count || 0,
        hasVoted: votedSet.has(row.id),
        isApproved: row.is_approved,
        createdAt: row.created_at,
      }));

      setResources(mapped);
    } catch {
      // keep existing UI state gracefully
    } finally {
      setIsLoading(false);
    }
  }, [campus.name, profile]);

  useEffect(() => {
    void loadResources();
    if (!isSupabaseConfigured || !profile) return;

    const channel = supabase
      .channel('library-live-global')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'resources' },
        () => void loadResources()
      )
      .subscribe();

    const refreshInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadResources();
      }
    }, 1000);

    return () => {
      window.clearInterval(refreshInterval);
      void supabase.removeChannel(channel);
    };
  }, [loadResources, profile]);

  const filteredResources = resources.filter((res) => {
    if (selectedCategory !== 'all' && res.category !== selectedCategory) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        res.courseCode.toLowerCase().includes(q) ||
        res.title.toLowerCase().includes(q) ||
        res.description.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleVote = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    playHapticSound('vote');
    const target = resources.find((r) => r.id === id);
    if (!target) return;
    const nextVoted = !target.hasVoted;

    setResources((prev) =>
      prev.map((r) =>
        r.id === id
          ? {
              ...r,
              hasVoted: nextVoted,
              votesCount: nextVoted ? r.votesCount + 1 : Math.max(0, r.votesCount - 1),
            }
          : r
      )
    );

    if (isSupabaseConfigured && profile) {
      try {
        if (nextVoted) {
          await supabase.from('resource_votes').insert({ resource_id: id, user_id: profile.id });
        } else {
          await supabase
            .from('resource_votes')
            .delete()
            .eq('resource_id', id)
            .eq('user_id', profile.id);
        }
      } catch {
        // ignore if restricted
      }
    }
  };

  const handleDownload = async (res: Resource, e: React.MouseEvent) => {
    e.stopPropagation();
    playHapticSound('click');

    setResources((prev) =>
      prev.map((r) => (r.id === res.id ? { ...r, downloadCount: r.downloadCount + 1 } : r))
    );

    if (isSupabaseConfigured && profile) {
      try {
        await supabase
          .from('resource_downloads')
          .insert({ resource_id: res.id, user_id: profile.id });
      } catch {
        // ignore tracking errors
      }
    }

    if (res.fileUrl && (res.fileUrl.startsWith('http') || res.fileUrl.startsWith('data:'))) {
      const a = document.createElement('a');
      a.href = res.fileUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.download = `${res.courseCode}_${res.title.replace(/\s+/g, '_')}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }

    const blob = new Blob(
      [
        `Educational Material: ${res.title}\nCourse: ${res.courseCode}\nFaculty: ${res.faculty}\n\n${res.description || 'Shared for peer study.'}`,
      ],
      { type: 'text/plain' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${res.courseCode}_${res.title.replace(/\s+/g, '_')}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseCode.trim() || !title.trim() || !copyrightConsent) return;
    setUploadError(null);
    setIsUploading(true);
    playHapticSound('send');

    const safeFileName = selectedFile?.name || `${courseCode.trim().toUpperCase()}_notes.txt`;
    const fileSize = selectedFile?.size || Math.max(1024, title.length * 64);
    const mimeType = selectedFile?.type || 'application/pdf';
    let fileUrl = `inline://quadanon/${Date.now()}_${encodeURIComponent(safeFileName)}`;

    try {
      if (isSupabaseConfigured && profile) {
        // Attempt real Storage upload if a file was picked
        if (selectedFile) {
          const storagePath = `${campus.id}/${profile.id}/${Date.now()}_${safeFileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
          const { data: uploadData, error: storageErr } = await supabase.storage
            .from('resources')
            .upload(storagePath, selectedFile, { upsert: false });

          if (!storageErr && uploadData?.path) {
            const { data: publicUrlData } = supabase.storage
              .from('resources')
              .getPublicUrl(uploadData.path);
            if (publicUrlData?.publicUrl) {
              fileUrl = publicUrlData.publicUrl;
            }
          } else if (selectedFile.size <= 350 * 1024) {
            // Small document fallback so every user can still download it directly
            const dataUrl = await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onload = () =>
                resolve(typeof reader.result === 'string' ? reader.result : fileUrl);
              reader.onerror = () => resolve(fileUrl);
              reader.readAsDataURL(selectedFile);
            });
            fileUrl = dataUrl;
          }
        }

        const { error: dbError } = await supabase.from('resources').insert({
          university_id: campus.id,
          uploader_id: profile.id,
          course_code: courseCode.trim().toUpperCase(),
          faculty: faculty.trim() || 'General Studies',
          title: title.trim(),
          description: description.trim() || null,
          category,
          file_url: fileUrl,
          file_size_bytes: fileSize,
          mime_type: mimeType,
          page_count: 1,
        });

        if (dbError) {
          setUploadError(dbError.message);
          setIsUploading(false);
          return;
        }

        await loadResources();
      } else {
        const localRes: Resource = {
          id: generateId(),
          universityId: campus.id,
          universityName: campus.name,
          uploaderId: profile?.id || 'anon',
          uploaderHandle: profile?.handle || 'CampusStudent',
          courseCode: courseCode.trim().toUpperCase(),
          faculty: faculty.trim() || 'General Studies',
          title: title.trim(),
          description: description.trim(),
          category,
          fileUrl,
          fileSizeBytes: fileSize,
          mimeType,
          pageCount: 1,
          downloadCount: 0,
          votesCount: 0,
          hasVoted: false,
          isApproved: true,
          createdAt: new Date().toISOString(),
        };
        setResources((prev) => [localRes, ...prev]);
      }

      setCourseCode('');
      setFaculty('');
      setTitle('');
      setDescription('');
      setSelectedFile(null);
      setCopyrightConsent(false);
      setIsUploadOpen(false);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleTakedownSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!takedownResource || !takedownReason.trim() || !takedownEmail.trim()) return;
    if (isSupabaseConfigured) {
      try {
        await supabase.from('takedown_requests').insert({
          resource_id: takedownResource.id,
          claimant_name: profile?.handle || 'Claimant',
          claimant_email: takedownEmail.trim(),
          reason: takedownReason.trim(),
        });
      } catch {
        // ignore
      }
    }
    setTakedownSuccess(true);
    setTimeout(() => {
      setTakedownSuccess(false);
      setTakedownResource(null);
      setTakedownReason('');
      setTakedownEmail('');
    }, 1500);
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-sky)] text-white shadow-sm">
              <BookOpen className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-mono text-base sm:text-lg font-extrabold text-[var(--text)]">
                The Library · Shared Docs
              </h1>
              <p className="text-xs text-[var(--muted)]">
                Past papers, lecture notes &amp; guides saved in the database and visible to all{' '}
                {campus.shortCode} students
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadResources()}
              aria-label="Refresh library"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)] hover:text-[var(--text)]"
            >
              <RefreshCw size={16} className={isLoading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={() => {
                playHapticSound('click');
                setIsUploadOpen(true);
              }}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--accent-sky)] px-4 font-mono text-xs font-extrabold text-white shadow-sm transition-transform active:scale-95"
            >
              <Plus size={15} /> Upload Doc
            </button>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="mt-4 flex flex-col sm:flex-row gap-3 border-t border-[var(--border)] pt-4">
          <div className="relative flex-1">
            <Search
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search course code, title, or topic..."
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] py-2 pl-9 pr-3 text-sm text-[var(--text)] outline-none focus:border-[var(--accent-sky)]"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`rounded-xl px-3 py-1.5 font-mono text-xs font-bold ${
                selectedCategory === 'all'
                  ? 'bg-[var(--accent-sky)] text-white'
                  : 'border border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)]'
              }`}
            >
              All ({resources.length})
            </button>
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-xl px-3 py-1.5 font-mono text-xs font-bold ${
                  selectedCategory === cat
                    ? 'bg-[var(--accent-sky)] text-white'
                    : 'border border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Exam Countdowns & Course Code Quick-Filter Chips */}
      <ExamCountdownBar onSelectCourse={(code) => setSearchQuery(code)} />

      {resources.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
            Courses:
          </span>
          {Array.from(new Set(resources.map((r) => r.courseCode))).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setSearchQuery((prev) => (prev === code ? '' : code))}
              className={`rounded-lg px-2.5 py-1 font-mono text-[11px] font-bold transition-colors ${
                searchQuery.toUpperCase() === code
                  ? 'bg-[var(--accent-sky)] text-white'
                  : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent-sky)]'
              }`}
            >
              {code}
            </button>
          ))}
        </div>
      )}

      {/* Resource Grid */}
      {filteredResources.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-7 w-7" />}
          title="No study docs shared yet"
          description="Upload past papers, notes, or revision guides so everyone at your campus can access and download them."
          actionLabel="Upload First Doc"
          onAction={() => setIsUploadOpen(true)}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredResources.map((res) => (
            <div
              key={res.id}
              onClick={() => setPreviewResource(res)}
              className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm transition-all hover:border-[var(--accent-sky)]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-lg bg-[var(--accent-sky)] px-2 py-0.5 font-mono text-[10px] font-extrabold text-white">
                    {res.courseCode}
                  </span>
                  <span className="font-mono text-[10px] text-[var(--muted)]">{res.category}</span>
                </div>
                <h3 className="mt-2.5 line-clamp-2 font-mono text-sm font-bold text-[var(--text)]">
                  {res.title}
                </h3>
                {res.description && (
                  <p className="mt-1 line-clamp-2 text-xs text-[var(--muted)]">{res.description}</p>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3">
                <span className="font-mono text-[10px] text-[var(--muted)]">
                  @{res.uploaderHandle} · {formatFileSize(res.fileSizeBytes)}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={(e) => void handleVote(res.id, e)}
                    aria-label="Upvote document"
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[11px] font-bold ${
                      res.hasVoted
                        ? 'border-transparent bg-[var(--accent-sky)] text-white'
                        : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)]'
                    }`}
                  >
                    <ThumbsUp size={12} /> {res.votesCount}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => void handleDownload(res, e)}
                    aria-label="Download document"
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 font-mono text-[11px] font-bold text-[var(--text)] hover:border-[var(--accent-sky)]"
                  >
                    <Download size={12} /> {res.downloadCount}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Upload Modal */}
      <Modal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        title="Upload to Campus Library"
      >
        <form onSubmit={(e) => void handleUploadSubmit(e)} className="space-y-4">
          {uploadError && (
            <p className="rounded-xl bg-[var(--accent-crimson)]/15 px-3 py-2 font-mono text-xs text-[var(--accent-crimson)]">
              {uploadError}
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-mono text-xs font-bold text-[var(--text)]">
                Course Code *
              </label>
              <input
                type="text"
                required
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                placeholder="e.g., CSC 214"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent-sky)]"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-xs font-bold text-[var(--text)]">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ResourceCategory)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent-sky)]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-mono text-xs font-bold text-[var(--text)]">
              Document Title *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Data Structures Past Paper 2025"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent-sky)]"
            />
          </div>

          <div>
            <label className="mb-1 block font-mono text-xs font-bold text-[var(--text)]">
              Faculty / Department
            </label>
            <input
              type="text"
              value={faculty}
              onChange={(e) => setFaculty(e.target.value)}
              placeholder="e.g., School of Computing"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent-sky)]"
            />
          </div>

          <div>
            <label className="mb-1 block font-mono text-xs font-bold text-[var(--text)]">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief summary of topics covered..."
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent-sky)]"
            />
          </div>

          <div>
            <label className="mb-1 block font-mono text-xs font-bold text-[var(--text)]">
              Attach File (PDF, DOCX, TXT, Image)
            </label>
            <input
              type="file"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className="w-full rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--muted)]"
            />
          </div>

          <label className="flex items-start gap-2 text-xs text-[var(--muted)]">
            <input
              type="checkbox"
              checked={copyrightConsent}
              onChange={(e) => setCopyrightConsent(e.target.checked)}
              className="mt-0.5 rounded"
            />
            <span>
              I confirm this document is safe to share for peer study and contains no private
              personal data.
            </span>
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsUploadOpen(false)}
              className="rounded-xl border border-[var(--border)] px-4 py-2 font-mono text-xs font-bold text-[var(--muted)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isUploading || !copyrightConsent}
              className="rounded-xl bg-[var(--accent-sky)] px-4 py-2 font-mono text-xs font-extrabold text-white disabled:opacity-50"
            >
              {isUploading ? 'Saving...' : 'Publish to Library'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Preview Modal */}
      <Modal
        isOpen={!!previewResource}
        onClose={() => setPreviewResource(null)}
        title={previewResource?.title || 'Document Details'}
      >
        {previewResource && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-[var(--accent-sky)] px-2.5 py-1 font-mono text-xs font-extrabold text-white">
                {previewResource.courseCode}
              </span>
              <span className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--text)]">
                {previewResource.category}
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--accent-emerald)]">
                <ShieldCheck size={14} /> Visible to {campus.shortCode}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-[var(--text)]">
              {previewResource.description || 'No description provided.'}
            </p>
            <div className="flex items-center justify-between border-t border-[var(--border)] pt-3">
              <button
                type="button"
                onClick={() => {
                  setTakedownResource(previewResource);
                  setPreviewResource(null);
                }}
                className="inline-flex items-center gap-1 font-mono text-xs text-[var(--muted)] hover:text-[var(--accent-crimson)]"
              >
                <Flag size={13} /> Request takedown
              </button>
              <button
                type="button"
                onClick={(e) => void handleDownload(previewResource, e)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-sky)] px-4 py-2 font-mono text-xs font-extrabold text-white"
              >
                <Download size={14} /> Download
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Takedown Modal */}
      <Modal
        isOpen={!!takedownResource}
        onClose={() => setTakedownResource(null)}
        title="Request Document Takedown"
      >
        {takedownSuccess ? (
          <div className="flex items-center gap-2 rounded-xl bg-[var(--accent-emerald)]/15 p-4 font-mono text-xs font-bold text-[var(--accent-emerald)]">
            <Check size={16} /> Request submitted for moderator review.
          </div>
        ) : (
          <form onSubmit={(e) => void handleTakedownSubmit(e)} className="space-y-3">
            <input
              type="email"
              required
              value={takedownEmail}
              onChange={(e) => setTakedownEmail(e.target.value)}
              placeholder="Your email"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text)]"
            />
            <textarea
              required
              rows={3}
              value={takedownReason}
              onChange={(e) => setTakedownReason(e.target.value)}
              placeholder="Reason for takedown request"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text)]"
            />
            <button
              type="submit"
              className="rounded-xl bg-[var(--accent-crimson)] px-4 py-2 font-mono text-xs font-bold text-white"
            >
              Submit Request
            </button>
          </form>
        )}
      </Modal>
    </div>
  );
};
