import React, { useEffect, useState } from 'react';
import {
  evictCachedDriveImage,
  fetchCachedDriveImageUrl,
  getCachedDriveImageUrlSync,
} from '../services/apiClient';

interface DriveImageProps {
  driveFileId?: string;
  fullName: string;
  className?: string;
}

export const DriveImage: React.FC<DriveImageProps> = ({
  driveFileId,
  fullName,
  className = 'w-12 h-12 rounded-lg',
}) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(() => getCachedDriveImageUrlSync(driveFileId));
  const [loading, setLoading] = useState<boolean>(() => Boolean(driveFileId && !getCachedDriveImageUrlSync(driveFileId)));
  const [imgLoaded, setImgLoaded] = useState<boolean>(() => Boolean(getCachedDriveImageUrlSync(driveFileId)));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;

    if (!driveFileId) {
      setBlobUrl(null);
      setLoading(false);
      setImgLoaded(false);
      setFailed(false);
      return;
    }

    const syncHit = getCachedDriveImageUrlSync(driveFileId);
    if (syncHit) {
      setBlobUrl(syncHit);
      setLoading(false);
      setImgLoaded(true);
      setFailed(false);
      return;
    }

    setLoading(true);
    setImgLoaded(false);
    setFailed(false);

    fetchCachedDriveImageUrl(driveFileId)
      .then((url) => {
        if (!active) return;
        setBlobUrl(url);
        setLoading(false);
        setFailed(false);
      })
      .catch(() => {
        if (!active) return;
        setFailed(true);
        setLoading(false);
        setBlobUrl(null);
      });

    return () => {
      active = false;
    };
  }, [driveFileId]);

  const initials = (fullName || 'IAB')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');

  if (!driveFileId || failed || (!blobUrl && !loading)) {
    return (
      <div
        className={`${className} bg-[#0B1F3B] text-[#F5D076] font-bold flex items-center justify-center shrink-0 border border-[#C69738]/40 select-none`}
        title={fullName}
      >
        <span className="text-xs tracking-wider">{initials || 'IAB'}</span>
      </div>
    );
  }

  return (
    <div className={`${className} relative overflow-hidden shrink-0 border border-slate-200 bg-slate-100`}>
      {!imgLoaded && (
        <div
          className="absolute inset-0 bg-gradient-to-br from-slate-200 via-slate-100 to-slate-200 animate-pulse flex items-center justify-center"
          aria-hidden="true"
        >
          <span className="text-[11px] font-bold tracking-wider text-slate-400 select-none">
            {initials || 'IAB'}
          </span>
        </div>
      )}
      {blobUrl && (
        <img
          src={blobUrl}
          alt={`Foto profil ${fullName}`}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setImgLoaded(true)}
          onError={() => {
            if (driveFileId) evictCachedDriveImage(driveFileId);
            setFailed(true);
          }}
          className={`w-full h-full object-cover transition-opacity duration-200 ${
            imgLoaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
};
