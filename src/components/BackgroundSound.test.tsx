import { act, fireEvent, render, screen } from '@testing-library/react';
import BackgroundSound from './BackgroundSound';

class TestAudio extends EventTarget {
  static tracks: TestAudio[] = [];
  play = vi.fn().mockResolvedValue(undefined);
  pause = vi.fn();
  load = vi.fn();
  removeAttribute = vi.fn();
  loop = false;

  constructor(public src: string) {
    super();
    TestAudio.tracks.push(this);
  }
}

const flush = () => act(async () => Promise.resolve());
const ready = (audio: TestAudio) =>
  act(async () => {
    audio.dispatchEvent(new Event('canplaythrough'));
  });

beforeEach(() => {
  TestAudio.tracks = [];
  vi.stubGlobal('Audio', TestAudio);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('does not play superseded operation tracks when their media loads late', async () => {
  vi.useFakeTimers();
  const { rerender } = render(<BackgroundSound url="addition.mp3" />);
  const [addition] = TestAudio.tracks;
  await ready(addition);
  expect(addition.play).toHaveBeenCalledOnce();

  rerender(<BackgroundSound url="subtraction.mp3" />);
  rerender(<BackgroundSound url="division.mp3" />);
  const [, subtraction, division] = TestAudio.tracks;
  await act(async () => vi.advanceTimersByTimeAsync(1100));
  await ready(division);
  await ready(subtraction);

  expect(addition.pause).toHaveBeenCalled();
  expect(subtraction.play).not.toHaveBeenCalled();
  expect(division.play).toHaveBeenCalledOnce();
});

it('keeps a pause made while the next operation track is loading', async () => {
  const { rerender } = render(<BackgroundSound url="addition.mp3" />);
  await ready(TestAudio.tracks[0]);
  rerender(<BackgroundSound url="subtraction.mp3" />);
  const next = TestAudio.tracks[1];

  fireEvent.click(
    screen.getByRole('button', { name: 'Pause background music' }),
  );
  await ready(next);
  expect(next.play).not.toHaveBeenCalled();

  fireEvent.click(
    screen.getByRole('button', { name: 'Play background music' }),
  );
  await flush();
  expect(next.play).toHaveBeenCalledOnce();
});

it('does not start a pending replacement track after leaving the game', async () => {
  vi.useFakeTimers();
  const { rerender, unmount } = render(<BackgroundSound url="addition.mp3" />);
  await ready(TestAudio.tracks[0]);
  rerender(<BackgroundSound url="subtraction.mp3" />);
  const next = TestAudio.tracks[1];
  unmount();

  await act(async () => vi.advanceTimersByTimeAsync(1100));
  await ready(next);
  expect(next.play).not.toHaveBeenCalled();
  expect(next.pause).toHaveBeenCalled();
});

it('does not let a rejected retired play request stop the next track', async () => {
  const { rerender } = render(<BackgroundSound url="addition.mp3" />);
  const [initial] = TestAudio.tracks;
  let rejectPlay!: (error: Error) => void;
  initial.play.mockReturnValueOnce(
    new Promise<void>((_, reject) => {
      rejectPlay = reject;
    }),
  );
  await ready(initial);
  rerender(<BackgroundSound url="subtraction.mp3" />);
  await act(async () => rejectPlay(new Error('Playback interrupted')));
  const next = TestAudio.tracks[1];
  await ready(next);
  expect(next.play).toHaveBeenCalledOnce();
  expect(
    screen.getByRole('button', { name: 'Pause background music' }),
  ).toBeInTheDocument();
});

it('keeps a manual play control when the browser blocks autoplay', async () => {
  render(<BackgroundSound url="addition.mp3" />);
  const [audio] = TestAudio.tracks;
  audio.play.mockRejectedValueOnce(new Error('Autoplay blocked'));
  await ready(audio);
  fireEvent.click(
    screen.getByRole('button', { name: 'Play background music' }),
  );
  await flush();
  expect(audio.play).toHaveBeenCalledTimes(2);
  expect(
    screen.getByRole('button', { name: 'Pause background music' }),
  ).toBeInTheDocument();
});

it('can pause an autoplay request before the browser finishes starting it', async () => {
  render(<BackgroundSound url="addition.mp3" />);
  const [audio] = TestAudio.tracks;
  let finishPlay!: () => void;
  audio.play.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finishPlay = resolve;
    }),
  );
  await ready(audio);
  fireEvent.click(
    screen.getByRole('button', { name: 'Pause background music' }),
  );
  await act(async () => finishPlay());
  expect(audio.pause).toHaveBeenCalled();
  expect(
    screen.getByRole('button', { name: 'Play background music' }),
  ).toBeInTheDocument();
});

it('can mute before the first track is ready and start it with a later gesture', async () => {
  render(<BackgroundSound url="addition.mp3" />);
  const [audio] = TestAudio.tracks;

  fireEvent.click(
    screen.getByRole('button', { name: 'Pause background music' }),
  );
  expect(audio.play).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole('button', { name: 'Play background music' }),
  );
  expect(audio.play).toHaveBeenCalledOnce();
  await ready(audio);
  expect(audio.play).toHaveBeenCalledOnce();
});

it('does not start the first track if muted while it is still loading', async () => {
  render(<BackgroundSound url="addition.mp3" />);
  const [audio] = TestAudio.tracks;
  fireEvent.click(
    screen.getByRole('button', { name: 'Pause background music' }),
  );
  await ready(audio);
  expect(audio.play).not.toHaveBeenCalled();
  expect(
    screen.getByRole('button', { name: 'Play background music' }),
  ).toBeInTheDocument();
});
