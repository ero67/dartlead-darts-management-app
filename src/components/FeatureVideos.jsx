import React, { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Play } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { VIDEO_GROUPS } from '../data/featureVideos';
import { getPublicAppUrl } from '../utils/publicUrl';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

// The Android build leaves the files out (npm run android:sync) and plays them from the website.
const BASE = `${Capacitor.isNativePlatform() ? getPublicAppUrl() : ''}/videos`;
const FRAME = 'aspect-[3/4] w-full rounded-xl border bg-zinc-950 object-cover';

function Clip({ src, poster, title }) {
  const { t } = useLanguage();
  const videoRef = useRef(null);
  const [hasFailed, setHasFailed] = useState(false);

  // The button that was tapped is gone: keep keyboard focus on what replaced it.
  useEffect(() => { videoRef.current?.focus({ preventScroll: true }); }, []);

  if (hasFailed) {
    return <p role="alert" className={`${FRAME} flex items-center justify-center p-6 text-center text-sm text-zinc-300`}>{t('videos.failed')}</p>;
  }
  return (
    <video ref={videoRef} src={src} poster={poster} aria-label={title} className={FRAME} autoPlay muted playsInline controls onError={() => setHasFailed(true)} />
  );
}

function VideoTile({ id, isPlaying, onPlay }) {
  const { t, language } = useLanguage();
  const file = `${BASE}/${language}/${id}`;
  const title = t(`videos.items.${id}.title`);

  if (isPlaying) return <Clip key={file} src={`${file}.mp4`} poster={`${file}.webp`} title={title} />;
  return (
    <button type="button" onClick={() => onPlay(id)} aria-label={t('videos.play', { title })} className="group relative rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring">
      <img src={`${file}.webp`} alt="" width="648" height="864" loading="lazy" className={FRAME} />
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform group-hover:scale-110 motion-reduce:transition-none">
          <Play className="ml-0.5 size-6 fill-current" />
        </span>
      </span>
    </button>
  );
}

// One video per row, its steps beside it. Nothing but the still pictures loads until
// a video is tapped; starting one stops the other.
function VideoList({ ids }) {
  const { t } = useLanguage();
  const [playingId, setPlayingId] = useState(null);
  return (
    <ul className="flex flex-col gap-8">
      {ids.map(id => (
        <li key={id} className="grid gap-3 sm:grid-cols-2 sm:items-center sm:gap-6 lg:grid-cols-3">
          <VideoTile id={id} isPlaying={playingId === id} onPlay={setPlayingId} />
          <div className="flex flex-col gap-5 lg:col-span-2 lg:pl-4">
            <div className="flex flex-col gap-1">
              <h3 className="font-semibold leading-snug">{t(`videos.items.${id}.title`)}</h3>
              <p className="text-sm text-muted-foreground">{t(`videos.items.${id}.desc`)}</p>
            </div>
            {/* Not on a phone: there the captions in the video, right above, say the same. */}
            <div className="hidden gap-8 sm:block lg:columns-2">
              {t(`videos.items.${id}.chapters`).map(({ title, steps }) => (
                <div key={steps[0]} className="mb-5 flex break-inside-avoid flex-col gap-2">
                  {title && <h4 className="text-sm font-semibold">{title}</h4>}
                  <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm marker:font-medium marker:text-primary">
                    {steps.map(step => <li key={step} className="pl-1">{step}</li>)}
                  </ol>
                </div>
              ))}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function FeatureVideos() {
  const { t } = useLanguage();
  return (
    <Tabs defaultValue="everyone" className="gap-6">
      <TabsList>
        {Object.keys(VIDEO_GROUPS).map(group => <TabsTrigger key={group} value={group} className="px-4">{t(`videos.groups.${group}`)}</TabsTrigger>)}
      </TabsList>
      {Object.entries(VIDEO_GROUPS).map(([group, ids]) => <TabsContent key={group} value={group}><VideoList ids={ids} /></TabsContent>)}
    </Tabs>
  );
}

export function GuidesPage() {
  const { t } = useLanguage();
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 p-4 text-foreground md:p-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t('videos.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('videos.description')}</p>
      </div>
      <FeatureVideos />
    </div>
  );
}
