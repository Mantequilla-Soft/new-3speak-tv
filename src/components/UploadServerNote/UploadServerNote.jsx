import { useTranslation } from 'react-i18next';
import { uploadServerHost } from '../../utils/uploadServerHost';
import './UploadServerNote.scss';

/**
 * The small muted line under an upload's progress bar that names the server
 * taking the file: "Upload server: embed2.3speak.tv" (owner 2026-12-20). When an
 * upload is spread over several servers, or switches to another one mid-way,
 * this is the first thing a screenshot of a stuck upload has to say.
 *
 * `url` is whatever the upload actually used (a full URL, a base or a host);
 * only its host is shown, never a path, query string or token. Nothing renders
 * until the server is known.
 */
export default function UploadServerNote({ url, className = '' }) {
  const { t } = useTranslation();
  const host = uploadServerHost(url);
  if (!host) return null;
  return (
    <small className={`upload-server-note${className ? ` ${className}` : ''}`} data-testid="upload-server-note">
      {t('upload.progress.uploadServer', { host })}
    </small>
  );
}
