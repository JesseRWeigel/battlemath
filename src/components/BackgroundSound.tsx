import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from 'react-native';

export interface BackgroundSoundProps {
  url: string;
}

const BackgroundSound = ({ url }: BackgroundSoundProps) => {
  const [isReady, setReady] = useState(false);
  const [isPlaying, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const wantsPlayRef = useRef(true);
  const playRequestRef = useRef(0);

  const play = useCallback(async (audio: HTMLAudioElement) => {
    const request = ++playRequestRef.current;
    try {
      await audio.play();
      if (audioRef.current !== audio || !wantsPlayRef.current) {
        audio.pause();
      }
    } catch {
      // A current request may be blocked by the browser. Keep the control
      // ready for a manual retry, but ignore failures from retired tracks.
      if (audioRef.current === audio && request === playRequestRef.current) {
        wantsPlayRef.current = false;
        setPlaying(false);
      }
    }
  }, []);

  useEffect(() => {
    const audio = new Audio(url);
    audio.loop = true;
    audioRef.current = audio;
    setReady(false);

    const onReady = () => {
      if (audioRef.current !== audio) return;

      setReady(true);
      if (wantsPlayRef.current) {
        setPlaying(true);
        void play(audio);
      }
    };
    audio.addEventListener('canplaythrough', onReady, { once: true });
    audio.load();

    // Release the old track before creating another. A delayed media event
    // must never start an operation's music after the player has left it.
    return () => {
      audioRef.current = null;
      audio.removeEventListener('canplaythrough', onReady);
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    };
  }, [url, play]);

  const handleTogglePress = () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      wantsPlayRef.current = false;
      ++playRequestRef.current;
      audio.pause();
      setPlaying(false);
    } else {
      wantsPlayRef.current = true;
      setPlaying(true);
      if (isReady) void play(audio);
    }
  };

  return (
    <>
      {(isReady || isPlaying) && (
        <Button
          onPress={handleTogglePress}
          title={isPlaying ? '\uD83D\uDD0A' : '\uD83D\uDD07'}
          accessibilityLabel={
            isPlaying ? 'Pause background music' : 'Play background music'
          }
        />
      )}
    </>
  );
};

export default BackgroundSound;
