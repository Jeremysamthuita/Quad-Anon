import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { Modal } from '../../components/Modal';
import { AVATAR_STICKER_LIBRARY } from '../../data/avatarLibrary';
import { playHapticSound } from '../../utils/sound';
import { AvatarMask } from '../../components/AvatarMask';
import { Sparkles, Download, Trash2, Building2 } from 'lucide-react';
import {
  ONLINE_AVATAR_COLLECTIONS,
  getDiceBearAvatarUrl,
  generateRandomSeed,
} from '../../data/onlineAvatars';

export const ProfileModal: React.FC = () => {
  const { profile, campus, activeModal, closeModal, setProfile, signOut } = useAuth();
  const [handleInput, setHandleInput] = useState(profile?.handle || 'CampusStudent');
  const [selectedAvatar, setSelectedAvatar] = useState(profile?.avatarStyle || 'phantom_ghostling');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Avatar modes: presets | online | upload
  const [avatarTab, setAvatarTab] = useState<'presets' | 'online' | 'upload'>('presets');
  const [onlineCollection, setOnlineCollection] = useState('bottts-neutral');
  const [modalSeeds, setModalSeeds] = useState<string[]>(() =>
    Array.from({ length: 8 }, () => generateRandomSeed())
  );
  const modalFileRef = useRef<HTMLInputElement | null>(null);
  const [modalUploadError, setModalUploadError] = useState<string | null>(null);

  const handleModalUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setModalUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setModalUploadError('Please select a PNG, JPG, or WebP image.');
      return;
    }
    if (file.size > 100 * 1024) {
      setModalUploadError(`Image is ${(file.size / 1024).toFixed(1)} KB. Must be under 100 KB.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      if (dataUrl) setSelectedAvatar(dataUrl);
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    if (activeModal !== 'profile' || !profile) return;
    setHandleInput(profile.handle);
    setSelectedAvatar(profile.avatarStyle);
  }, [activeModal, profile]);

  if (activeModal !== 'profile' || !profile) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    const nextHandle = handleInput.trim().replace(/^@/, '');
    if (nextHandle.length < 3 || nextHandle.length > 20) {
      setSaveError('Handles must be 3 to 20 characters long.');
      return;
    }
    try {
      if (nextHandle.toLowerCase() !== profile.handle.toLowerCase()) {
        const { checkHandleAvailability } = await import('../../lib/profiles');
        const availability = await checkHandleAvailability(
          nextHandle,
          profile.universityId,
          profile.id
        );
        if (!availability.available) {
          setSaveError(availability.message);
          return;
        }
      }

      await setProfile({
        ...profile,
        handle: nextHandle,
        avatarStyle: selectedAvatar,
      });
      playHapticSound('click');
      closeModal();
    } catch (error) {
      console.error('Unable to save profile changes.', error);
      setSaveError(
        error instanceof Error ? error.message : 'Could not save profile changes. Please try again.'
      );
    }
  };

  const handleDownloadData = () => {
    playHapticSound('click');
    const data = {
      profile,
      campus,
      exportedAt: new Date().toISOString(),
      notice: 'Pseudonymous QuadAnon student data export.',
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quadanon_export_${profile.handle}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDeleteAccount = () => {
    setConfirmDelete(true);
  };

  const handleConfirmSignOut = async () => {
    try {
      await signOut();
      setConfirmDelete(false);
      closeModal();
    } catch (error) {
      console.error('Unable to sign out.', error);
      setSaveError(
        error instanceof Error ? error.message : 'Could not sign out. Please try again.'
      );
      setConfirmDelete(false);
    }
  };

  return (
    <>
      <Modal
        isOpen={activeModal === 'profile' && !confirmDelete}
        onClose={closeModal}
        title="Pseudonymous Student Profile"
        description={`Profile linked to ${campus.name}.`}
        maxWidth="md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {/* Campus Badge */}
          <div className="p-3 rounded-2xl bg-canvas border border-border-glass flex items-center gap-3 text-xs font-mono">
            <Building2 className="w-5 h-5 text-mint" aria-hidden="true" />
            <div>
              <div className="font-bold text-text-primary">{campus.name}</div>
              <div className="text-[10px] text-text-secondary">{campus.county} Campus Network</div>
            </div>
          </div>

          {/* Handle */}
          <div>
            <label className="block text-xs font-mono font-bold text-text-primary mb-1">
              Pseudonymous Handle
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-text-muted">
                @
              </span>
              <input
                type="text"
                value={handleInput}
                onChange={(e) => setHandleInput(e.target.value)}
                className="w-full pl-8 pr-3 py-2.5 rounded-xl bg-canvas border border-border-glass text-xs font-mono text-text-primary outline-none focus:border-mint"
                required
              />
            </div>
          </div>

          {/* Avatar Selection */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-mono font-bold text-text-primary flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-peach" aria-hidden="true" />
                <span>Choose Avatar</span>
              </label>
              <div className="flex items-center gap-1">
                <AvatarMask avatarStyle={selectedAvatar} size={24} />
              </div>
            </div>

            <div className="mb-3 flex rounded-xl bg-canvas p-1 text-[11px] font-mono border border-border-glass">
              <button
                type="button"
                onClick={() => setAvatarTab('presets')}
                className={`flex-1 py-1 rounded-lg text-center transition ${
                  avatarTab === 'presets'
                    ? 'bg-white/20 text-text-primary font-bold'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                Stickers
              </button>
              <button
                type="button"
                onClick={() => setAvatarTab('online')}
                className={`flex-1 py-1 rounded-lg text-center transition ${
                  avatarTab === 'online'
                    ? 'bg-white/20 text-text-primary font-bold'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                Online Hub
              </button>
              <button
                type="button"
                onClick={() => setAvatarTab('upload')}
                className={`flex-1 py-1 rounded-lg text-center transition ${
                  avatarTab === 'upload'
                    ? 'bg-white/20 text-text-primary font-bold'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                Upload PNG
              </button>
            </div>

            {avatarTab === 'presets' && (
              <div className="grid grid-cols-4 gap-2">
                {AVATAR_STICKER_LIBRARY.map((sticker) => {
                  const isSelected = selectedAvatar === sticker.id;
                  return (
                    <button
                      key={sticker.id}
                      type="button"
                      onClick={() => setSelectedAvatar(sticker.id)}
                      className={`min-h-[64px] p-2 rounded-2xl border text-center transition-all flex flex-col items-center justify-center space-y-1 ${
                        isSelected
                          ? 'bg-white/15 border-mint shadow-md scale-105'
                          : 'bg-canvas border-border-glass hover:border-text-muted'
                      }`}
                    >
                      <AvatarMask avatarStyle={sticker.id} size={30} />
                      <span className="text-[10px] font-mono text-text-secondary truncate w-full">
                        {sticker.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {avatarTab === 'online' && (
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <select
                    value={onlineCollection}
                    onChange={(e) => setOnlineCollection(e.target.value)}
                    className="rounded-xl border border-border-glass bg-canvas px-2 py-1 text-[11px] font-mono text-text-primary outline-none"
                  >
                    {ONLINE_AVATAR_COLLECTIONS.map((c) => (
                      <option key={c.id} value={c.style}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      setModalSeeds(Array.from({ length: 8 }, () => generateRandomSeed()))
                    }
                    className="rounded-xl border border-border-glass bg-canvas px-2.5 py-1 text-[11px] font-mono text-mint hover:bg-white/10"
                  >
                    🎲 Shuffle
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {modalSeeds.map((seed) => {
                    const url = getDiceBearAvatarUrl(onlineCollection, seed);
                    const isSelected = selectedAvatar === url;
                    return (
                      <button
                        key={seed}
                        type="button"
                        onClick={() => setSelectedAvatar(url)}
                        className={`min-h-[64px] p-2 rounded-2xl border text-center transition-all flex flex-col items-center justify-center space-y-1 ${
                          isSelected
                            ? 'bg-white/15 border-mint shadow-md scale-105'
                            : 'bg-canvas border-border-glass hover:border-text-muted'
                        }`}
                      >
                        <AvatarMask avatarStyle={url} size={32} />
                        <span className="text-[9px] font-mono text-text-secondary truncate w-full">
                          {seed.split('_')[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {avatarTab === 'upload' && (
              <div>
                <input
                  type="file"
                  ref={modalFileRef}
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleModalUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => modalFileRef.current?.click()}
                  className="w-full flex flex-col items-center justify-center rounded-2xl border border-dashed border-border-glass bg-canvas p-4 text-center hover:border-mint transition"
                >
                  <AvatarMask avatarStyle={selectedAvatar} size={44} className="mb-2" />
                  <span className="text-xs font-mono font-bold text-text-primary">
                    Click to select PNG from device
                  </span>
                  <span className="text-[10px] font-mono text-text-muted mt-0.5">
                    Must be under 100 KB
                  </span>
                </button>
                {modalUploadError && (
                  <p className="mt-1 text-xs text-danger font-mono">{modalUploadError}</p>
                )}
              </div>
            )}
          </div>

          {saveError && (
            <p
              role="alert"
              className="rounded-xl border border-danger/40 bg-danger/10 p-3 text-xs text-danger"
            >
              {saveError}
            </p>
          )}

          {/* Data Rights: Download Data & Account Deletion */}
          <div className="pt-2 border-t border-border-glass flex items-center justify-between">
            <button
              type="button"
              onClick={handleDownloadData}
              className="text-xs font-mono text-text-secondary hover:text-text-primary flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download My Data</span>
            </button>

            <button
              type="button"
              onClick={handleDeleteAccount}
              className="text-xs font-mono text-danger hover:underline flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Delete Account</span>
            </button>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={closeModal}
              className="px-4 py-2 rounded-xl text-xs font-mono text-text-secondary min-h-[44px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-full bg-mint text-neutral-900 font-mono text-xs font-bold min-h-[44px]"
            >
              Save Changes
            </button>
          </div>
        </form>
      </Modal>
      <Modal
        isOpen={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Sign out or delete account?"
        description="Choose whether to end this session or permanently erase your account."
      >
        <div className="space-y-3 text-sm text-text-secondary">
          <p>
            <span className="font-semibold text-text-primary">Sign out</span> ends this session and
            keeps your account and content on the server so you can sign back in with your username
            and password.
          </p>
          <p>
            <span className="font-semibold text-danger">Delete account</span> permanently removes
            your profile and all content from both the app and server, keeping only anonymized
            weekly/monthly Radar summaries until they expire after 30 days.
          </p>
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmDelete(false)}
            className="min-h-[44px] rounded-xl px-4 py-2 text-xs font-mono text-text-secondary"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirmSignOut}
            className="min-h-[44px] rounded-full border border-border-glass bg-surface-2 px-5 py-2 text-xs font-mono font-bold text-text-primary"
          >
            Sign out
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirmDelete(false);
              closeModal();
              window.location.assign('/delete-account');
            }}
            className="min-h-[44px] rounded-full bg-danger px-5 py-2 text-xs font-mono font-bold text-white"
          >
            Delete account
          </button>
        </div>
      </Modal>
    </>
  );
};
