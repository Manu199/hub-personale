import {
  File,
  FileArchive,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Folder,
  type LucideIcon,
} from 'lucide-react';
import type { DriveEntry } from '@qg/shared';

function iconFor(entry: Pick<DriveEntry, 'kind' | 'mime'>): LucideIcon {
  if (entry.kind === 'folder') return Folder;
  const mime = entry.mime;
  if (mime.startsWith('image/')) return FileImage;
  if (mime.startsWith('video/')) return FileVideo;
  if (mime.startsWith('audio/')) return FileAudio;
  if (
    mime === 'application/pdf' ||
    mime.startsWith('text/') ||
    mime.includes('word') ||
    mime.includes('opendocument.text')
  ) {
    return FileText;
  }
  if (mime.includes('sheet') || mime === 'text/csv') return FileSpreadsheet;
  if (mime.includes('zip') || mime.includes('compressed') || mime.includes('tar'))
    return FileArchive;
  return File;
}

const ICONS: LucideIcon[] = [
  Folder,
  FileImage,
  FileVideo,
  FileAudio,
  FileText,
  FileSpreadsheet,
  FileArchive,
  File,
];

/** The icon for a file type (one component, so React keeps it stable between renders). */
export function FileIcon({
  entry,
  className,
}: {
  entry: Pick<DriveEntry, 'kind' | 'mime'>;
  className?: string;
}) {
  const index = ICONS.indexOf(iconFor(entry));
  switch (index) {
    case 0:
      return <Folder className={className} aria-hidden />;
    case 1:
      return <FileImage className={className} aria-hidden />;
    case 2:
      return <FileVideo className={className} aria-hidden />;
    case 3:
      return <FileAudio className={className} aria-hidden />;
    case 4:
      return <FileText className={className} aria-hidden />;
    case 5:
      return <FileSpreadsheet className={className} aria-hidden />;
    case 6:
      return <FileArchive className={className} aria-hidden />;
    default:
      return <File className={className} aria-hidden />;
  }
}
