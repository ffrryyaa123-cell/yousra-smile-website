type GoogleTokenResponse = {
  access_token?: string;
  error?: string;
  error_description?: string;
};

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: GoogleTokenResponse) => void;
          }) => { requestAccessToken: (options?: { prompt?: string }) => void };
        };
      };
    };
  }
}

let gisPromise: Promise<void> | null = null;

const loadGoogleIdentityServices = (isEnglish = false): Promise<void> => {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-yousra-gis="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error(isEnglish ? 'Google sign-in could not be loaded.' : 'تعذر تحميل خدمة تسجيل الدخول من Google.')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.yousraGis = 'true';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(isEnglish ? 'Google sign-in could not be loaded.' : 'تعذر تحميل خدمة تسجيل الدخول من Google.'));
    document.head.appendChild(script);
  });
  return gisPromise;
};

const requestYouTubeAccessToken = async (clientId: string, isEnglish = false): Promise<string> => {
  await loadGoogleIdentityServices(isEnglish);
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) throw new Error(isEnglish ? 'Google OAuth is currently unavailable.' : 'خدمة Google OAuth غير متاحة حالياً.');

  return new Promise((resolve, reject) => {
    const tokenClient = oauth2.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/youtube.upload',
      callback: response => {
        if (response.access_token) resolve(response.access_token);
        else reject(new Error(response.error_description || response.error || (isEnglish ? 'YouTube account access was not approved.' : 'لم تتم الموافقة على ربط YouTube.')));
      },
    });
    tokenClient.requestAccessToken({ prompt: 'consent' });
  });
};

const resolveVideoUrl = (videoUrl: string, isEnglish = false): string => {
  if (!videoUrl) throw new Error(isEnglish ? 'This review has no video file that can be uploaded to YouTube.' : 'هذا الفيديو لا يحتوي رابط ملف يمكن رفعه إلى YouTube.');
  const resolved = new URL(videoUrl, window.location.origin).toString();
  if (/youtube\.com\/watch|youtu\.be\//i.test(resolved)) {
    throw new Error(isEnglish ? 'This entry already points to a YouTube video, not an uploadable video file.' : 'هذا السجل يشير إلى فيديو موجود أصلاً على YouTube، وليس ملف فيديو من الموقع لإعادة رفعه.');
  }
  return resolved;
};

export interface YouTubePublishInput {
  clientId: string;
  videoUrl: string;
  title: string;
  description: string;
  tags?: string[];
  privacyStatus?: 'public' | 'unlisted' | 'private';
  language?: 'ar' | 'en';
  onProgress?: (message: string) => void;
}

export interface YouTubePublishResult {
  id: string;
  url: string;
}

const sanitizeYouTubeTags = (tags: string[]): string[] => {
  const unique = new Set<string>();
  let totalLength = 0;

  for (const rawTag of tags) {
    const tag = String(rawTag)
      .replace(/^#+/, '')
      .replace(/[<>\u0000-\u001F\u007F]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);
    if (!tag || /https?:\/\//i.test(tag)) continue;
    const key = tag.toLocaleLowerCase();
    if (unique.has(key) || totalLength + tag.length > 450) continue;
    unique.add(key);
    totalLength += tag.length;
  }

  return Array.from(unique);
};

export async function publishVideoToYouTube(input: YouTubePublishInput): Promise<YouTubePublishResult> {
  const isEnglish = input.language === 'en';
  const clientId = input.clientId.trim();
  if (!clientId) throw new Error(isEnglish ? 'Add the YouTube OAuth Client ID in General settings first.' : 'أضيفي YouTube OAuth Client ID في الإعدادات العامة أولاً.');

  const videoUrl = resolveVideoUrl(input.videoUrl, isEnglish);
  input.onProgress?.(isEnglish ? 'Connecting your YouTube account…' : 'جاري ربط حساب YouTube...');
  const accessToken = await requestYouTubeAccessToken(clientId, isEnglish);

  input.onProgress?.(isEnglish ? 'Loading the video file from Yousra Smile…' : 'جاري جلب ملف الفيديو من Yousra Smile...');
  const videoResponse = await fetch(videoUrl, { mode: 'cors' });
  if (!videoResponse.ok) throw new Error(isEnglish ? `The video file could not be loaded (${videoResponse.status}).` : `تعذر قراءة ملف الفيديو من الموقع (${videoResponse.status}).`);
  const videoBlob = await videoResponse.blob();
  if (!videoBlob.size) throw new Error(isEnglish ? 'The video file is empty or unavailable.' : 'ملف الفيديو فارغ أو غير متاح.');

  const contentType = videoBlob.type || 'video/mp4';
  const sanitizedTags = sanitizeYouTubeTags(input.tags || []);
  const metadata = {
    snippet: {
      title: (input.title || 'Yousra Smile Review').slice(0, 100),
      description: (input.description || '').slice(0, 5000),
      ...(sanitizedTags.length ? { tags: sanitizedTags.slice(0, 25) } : {}),
      categoryId: '26',
    },
    status: {
      privacyStatus: input.privacyStatus || 'public',
      selfDeclaredMadeForKids: false,
    },
  };

  input.onProgress?.(isEnglish ? 'Starting the YouTube upload session…' : 'جاري إنشاء جلسة رفع الفيديو على YouTube...');
  const startUploadSession = (body: typeof metadata) => fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Length': String(videoBlob.size),
      'X-Upload-Content-Type': contentType,
    },
    body: JSON.stringify(body),
  });

  let initResponse = await startUploadSession(metadata);

  // YouTube can reject otherwise valid metadata when a generated tag contains an
  // unsupported character. Retry once without tags so publishing is not blocked.
  if (!initResponse.ok && initResponse.status === 400 && sanitizedTags.length) {
    const detail = await initResponse.clone().text().catch(() => '');
    if (/invalid video keywords|invalidVideoKeywords/i.test(detail)) {
      const { tags: _discardedTags, ...snippetWithoutTags } = metadata.snippet;
      initResponse = await startUploadSession({ ...metadata, snippet: snippetWithoutTags });
    }
  }

  if (!initResponse.ok) {
    const detail = await initResponse.text().catch(() => '');
    throw new Error(isEnglish ? `YouTube could not start the upload (${initResponse.status}). ${detail.slice(0, 240)}` : `YouTube رفض بدء الرفع (${initResponse.status}). ${detail.slice(0, 240)}`);
  }

  const uploadUrl = initResponse.headers.get('Location');
  if (!uploadUrl) throw new Error(isEnglish ? 'YouTube did not return an upload-session URL.' : 'YouTube لم يُرجع رابط جلسة الرفع.');

  input.onProgress?.(isEnglish ? 'Uploading the video to your channel…' : 'جاري رفع الفيديو مباشرة إلى قناتك...');
  const uploadResponse = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    body: videoBlob,
  });

  if (!uploadResponse.ok) {
    const detail = await uploadResponse.text().catch(() => '');
    throw new Error(isEnglish ? `The YouTube upload failed (${uploadResponse.status}). ${detail.slice(0, 240)}` : `فشل رفع الفيديو إلى YouTube (${uploadResponse.status}). ${detail.slice(0, 240)}`);
  }

  const result = await uploadResponse.json();
  if (!result?.id) throw new Error(isEnglish ? 'The upload completed, but YouTube did not return a video ID.' : 'تم الرفع لكن YouTube لم يُرجع معرّف الفيديو.');
  return { id: String(result.id), url: `https://www.youtube.com/watch?v=${result.id}` };
}
