import { StrictMode } from 'react';
import confetti from 'canvas-confetti';
import App from './App';
import { getTranslations } from './i18n';
import { computeAnswer } from './AppReducer';
import {
  generateDailyProblems,
  getDailyHistory,
  getTodayKey,
} from './utils/DailyChallenge';
import * as sounds from './utils/SoundEffects';

vi.mock('canvas-confetti', () => ({ default: vi.fn() }));

beforeEach(() => localStorage.clear());

import { act, render, screen, fireEvent, within } from '@testing-library/react';

it('renders without crashing', () => {
  render(<App />);

  expect(screen.getByText(/Battle Math/)).toBeInTheDocument();
});

it('changes translated labels through settings without corrupting the daily challenge', () => {
  localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
  render(<App />);
  fireEvent.click(screen.getByTestId('daily-challenge-button'));
  fireEvent.click(screen.getByLabelText('Show settings'));
  fireEvent.click(screen.getByText('ES'));
  expect(screen.getByRole('heading')).toHaveTextContent(
    getTranslations('es').title,
  );
  const saved = JSON.parse(localStorage.getItem('state')!);
  expect(saved.locale).toBe('es');
  expect(
    screen.getByRole('radiogroup', { name: 'Select language' }),
  ).toHaveTextContent('ES');
  fireEvent.click(screen.getByText('FR'));
  expect(JSON.parse(localStorage.getItem('state')!).locale).toBe('fr');
  expect(screen.getByRole('heading')).toHaveTextContent(
    getTranslations('fr').title,
  );
});

it('offers a labeled keyboard-operable practice checkbox and persists it', async () => {
  localStorage.setItem(
    'state',
    JSON.stringify({ hasSeenTutorial: true, bestScore: 42 }),
  );
  const { unmount } = render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  const checkbox = screen.getByRole('checkbox', { name: 'Untimed practice' });
  expect(checkbox).toHaveAccessibleDescription(/No countdown/);
  checkbox.focus();
  expect(checkbox).toHaveFocus();
  // DOM integration coverage; native browser and screen-reader QA remain manual.
  fireEvent.click(checkbox);
  expect(checkbox).toBeChecked();
  expect(JSON.parse(localStorage.getItem('state')!).practiceMode).toBe(true);
  fireEvent.click(screen.getByTestId('daily-challenge-button'));
  expect(screen.getByTestId('timer')).toHaveTextContent('Untimed practice');
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  unmount();
  render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  expect(
    screen.getByRole('checkbox', { name: 'Untimed practice' }),
  ).toBeChecked();
  expect(JSON.parse(localStorage.getItem('state')!).bestScore).toBe(42);
});

it('keeps the changing countdown out of score announcements', () => {
  vi.useFakeTimers();
  try {
    localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
    render(<App />);
    fireEvent.click(screen.getByTestId('daily-challenge-button'));
    const timer = screen.getByTestId('timer');
    expect(timer).toHaveTextContent('30s');
    expect(
      timer.closest('[aria-live="polite"], [aria-live="assertive"]'),
    ).toBeNull();
    expect(screen.getByTestId('score')).toHaveAttribute('aria-live', 'polite');

    act(() => vi.advanceTimersByTime(1000));

    expect(timer).toHaveTextContent('29s');
    expect(screen.getByTestId('score')).toHaveTextContent('Score: 0');
  } finally {
    vi.useRealTimers();
  }
});

it('records a challenge against the date it started across midnight', () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime(new Date(2026, 10, 24, 23, 59, 59));
    localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
    const problems = generateDailyProblems();
    render(<App />);
    fireEvent.click(screen.getByTestId('daily-challenge-button'));

    vi.setSystemTime(new Date(2026, 10, 25, 0, 0, 1));
    for (const { val1, operator, val2 } of problems) {
      fireEvent.change(screen.getByLabelText('Enter your answer'), {
        target: {
          value: String(
            computeAnswer(val1, operator as '+' | '-' | '*' | '/', val2),
          ),
        },
      });
      fireEvent.click(screen.getByTestId('submit'));
    }

    expect(getDailyHistory()).toEqual({
      '2026-11-24': expect.objectContaining({ completed: true, accuracy: 100 }),
    });
  } finally {
    vi.useRealTimers();
  }
});

it.each([false, true])(
  'replays the same Daily Challenge after victory (practice: %s)',
  (practiceMode) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const startedAt = new Date(2026, 10, 24, 23, 59, 59);
      vi.setSystemTime(startedAt);
      localStorage.setItem(
        'state',
        JSON.stringify({ hasSeenTutorial: true, practiceMode }),
      );
      const problems = generateDailyProblems(startedAt);
      render(<App />);
      fireEvent.click(screen.getByTestId('daily-challenge-button'));

      const finishRound = () => {
        for (const [index, { val1, val2, operator }] of problems.entries()) {
          expect(screen.getByTestId('enemy-count')).toHaveTextContent(
            `Enemies: ${problems.length - index}`,
          );
          expect(document.getElementById('val1')).toHaveTextContent(
            String(val1),
          );
          expect(document.getElementById('val2')).toHaveTextContent(
            String(val2),
          );
          fireEvent.change(screen.getByLabelText('Enter your answer'), {
            target: { value: String(computeAnswer(val1, operator, val2)) },
          });
          fireEvent.click(screen.getByTestId('submit'));
        }
      };

      finishRound();
      const firstResult = getDailyHistory(practiceMode);
      expect(Object.keys(firstResult)).toEqual(['2026-11-24']);
      vi.setSystemTime(new Date(2026, 10, 25, 0, 0, 1));
      fireEvent.click(screen.getByRole('button', { name: 'Play again' }));
      expect(screen.getByTestId('score')).toHaveTextContent('Score: 0');
      expect(screen.getByTestId('timer')).toHaveTextContent(
        practiceMode ? 'Untimed practice' : '30s',
      );
      finishRound();
      expect(getDailyHistory(practiceMode)).toEqual(firstResult);
      expect(getDailyHistory(!practiceMode)).toEqual({});
    } finally {
      vi.useRealTimers();
    }
  },
);

it.each(['midnight timer', 'returning to the tab'])(
  'unlocks the next daily challenge after %s without reloading',
  (refresh) => {
    vi.useFakeTimers();
    try {
      const beforeMidnight = new Date(2026, 10, 24, 23, 59, 59);
      vi.setSystemTime(beforeMidnight);
      localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
      localStorage.setItem(
        'dailyChallengeHistory',
        JSON.stringify({
          '2026-11-24': { score: 70, accuracy: 100, completed: true },
        }),
      );
      render(<App />);

      expect(screen.getByText(/Completed/)).toBeInTheDocument();
      expect(
        screen.queryByTestId('daily-challenge-button'),
      ).not.toBeInTheDocument();

      if (refresh === 'midnight timer') {
        act(() => vi.advanceTimersByTime(1000));
      } else {
        vi.setSystemTime(new Date(2026, 10, 25, 10));
        fireEvent(document, new Event('visibilitychange'));
      }

      expect(screen.getByText(/1 day streak/)).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('daily-challenge-button'));
      const [first] = generateDailyProblems(new Date(2026, 10, 25));
      expect(document.getElementById('val1')).toHaveTextContent(
        String(first.val1),
      );
      expect(document.getElementById('val2')).toHaveTextContent(
        String(first.val2),
      );
      expect(getDailyHistory()['2026-11-24']).toMatchObject({ score: 70 });
    } finally {
      vi.useRealTimers();
    }
  },
);

it.each([false, true])(
  'refreshes the open daily card when another tab completes the same mode (practice: %s)',
  (practiceMode) => {
    localStorage.setItem(
      'state',
      JSON.stringify({ hasSeenTutorial: true, practiceMode }),
    );
    render(<App />);
    const date = getTodayKey();
    const activeKey = practiceMode
      ? 'dailyPracticeHistory'
      : 'dailyChallengeHistory';
    const otherKey = practiceMode
      ? 'dailyChallengeHistory'
      : 'dailyPracticeHistory';
    const newValue = JSON.stringify({
      [date]: { date, score: 78, accuracy: 92, completed: true },
    });
    const fromOtherTab = (key: string | null, value: string | null) =>
      fireEvent(
        window,
        new StorageEvent('storage', {
          key,
          newValue: value,
          storageArea: localStorage,
        }),
      );

    localStorage.setItem(otherKey, newValue);
    fromOtherTab(otherKey, newValue);
    expect(screen.getByTestId('daily-challenge-button')).toBeInTheDocument();

    localStorage.setItem(activeKey, newValue);
    fromOtherTab(activeKey, newValue);
    expect(screen.getByText(/Score: 78.*Accuracy: 92%/)).toBeInTheDocument();
    expect(
      screen.queryByTestId('daily-challenge-button'),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/1 day streak/)).toBeInTheDocument();

    localStorage.clear();
    fromOtherTab(null, null);
    expect(screen.getByTestId('daily-challenge-button')).toBeInTheDocument();
    expect(screen.queryByText(/1 day streak/)).not.toBeInTheDocument();
  },
);

it('opens without overwriting unreadable saved game state', () => {
  localStorage.setItem('state', '{"truncated":');

  render(<App />);

  expect(screen.getByText(/Battle Math/)).toBeInTheDocument();
  expect(localStorage.getItem('state')).toBe('{"truncated":');
});

it('opens and starts a daily challenge when browser storage is blocked', () => {
  const getter = vi
    .spyOn(window, 'localStorage', 'get')
    .mockImplementation(() => {
      throw new DOMException('Storage is blocked', 'SecurityError');
    });
  try {
    render(<App />);
    fireEvent.click(screen.getByTestId('daily-challenge-button'));
    expect(screen.getByLabelText('Enter your answer')).toBeInTheDocument();
  } finally {
    getter.mockRestore();
  }
});

it('finishes a daily challenge without replacing malformed history', () => {
  localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
  localStorage.setItem('dailyChallengeHistory', 'null');
  const problems = generateDailyProblems();
  render(<App />);
  fireEvent.click(screen.getByTestId('daily-challenge-button'));
  for (const { val1, operator, val2 } of problems) {
    fireEvent.change(screen.getByLabelText('Enter your answer'), {
      target: {
        value: String(
          computeAnswer(val1, operator as '+' | '-' | '*' | '/', val2),
        ),
      },
    });
    fireEvent.click(screen.getByTestId('submit'));
  }
  expect(screen.getByText(/100%/)).toBeInTheDocument();
  expect(localStorage.getItem('dailyChallengeHistory')).toBe('null');
});

it('keeps the selected locale for the session when saving fails', () => {
  localStorage.setItem(
    'state',
    JSON.stringify({ hasSeenTutorial: true, locale: 'en' }),
  );
  const setItem = vi
    .spyOn(Storage.prototype, 'setItem')
    .mockImplementation(() => {
      throw new DOMException('Storage is full', 'QuotaExceededError');
    });
  try {
    render(<App />);
    fireEvent.click(screen.getByTestId('daily-challenge-button'));
    fireEvent.click(screen.getByLabelText('Show settings'));
    fireEvent.click(screen.getByText('ES'));
    expect(screen.getByRole('heading')).toHaveTextContent(
      getTranslations('es').title,
    );
    expect(JSON.parse(localStorage.getItem('state')!).locale).toBe('en');
  } finally {
    setItem.mockRestore();
  }
});

it('catches the countdown up after returning to a throttled tab', () => {
  vi.useFakeTimers();
  try {
    const startedAt = new Date(2026, 10, 28, 12).getTime();
    vi.setSystemTime(startedAt);
    localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
    render(<App />);
    fireEvent.click(screen.getByTestId('daily-challenge-button'));
    expect(screen.getByTestId('timer')).toHaveTextContent('30s');

    // Simulate wall time passing without callbacks while the tab is hidden.
    vi.setSystemTime(startedAt + 12_500);
    fireEvent(document, new Event('visibilitychange'));
    expect(screen.getByTestId('timer')).toHaveTextContent('18s');
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByTestId('timer')).toHaveTextContent('17s');

    vi.setSystemTime(startedAt + 35_000);
    fireEvent(document, new Event('visibilitychange'));
    expect(screen.getByTestId('timer')).toHaveTextContent('0s');
    expect(screen.getByLabelText('Enter your answer')).toBeInTheDocument();
  } finally {
    vi.useRealTimers();
  }
});

it('restarts the countdown when a new operation repeats both operands', () => {
  vi.useFakeTimers();
  const random = vi.spyOn(Math, 'random');
  try {
    vi.setSystemTime(new Date(2026, 11, 5, 12));
    localStorage.setItem(
      'state',
      JSON.stringify({
        hasSeenTutorial: true,
        mode: 'addition',
        difficulty: 'easy',
        modeType: 'wholeNumber',
        answerMode: 'type',
      }),
    );
    render(<App />);
    random.mockReturnValueOnce(0).mockReturnValueOnce(0);
    fireEvent.click(screen.getByTestId('free-play-button'));
    expect(document.getElementById('val1')).toHaveTextContent('1');
    expect(document.getElementById('val2')).toHaveTextContent('1');
    act(() => vi.advanceTimersByTime(12_000));
    expect(screen.getByTestId('timer')).toHaveTextContent('18s');

    fireEvent.click(screen.getByLabelText('Show settings'));
    random.mockReturnValueOnce(0).mockReturnValueOnce(0);
    fireEvent.click(screen.getByRole('radio', { name: '×' }));
    expect(document.getElementById('val1')).toHaveTextContent('1');
    expect(document.getElementById('val2')).toHaveTextContent('1');
    expect(screen.getByTestId('timer')).toHaveTextContent('30s');
  } finally {
    random.mockRestore();
    vi.useRealTimers();
  }
});

it('dismisses the streak milestone on time after another quick answer', () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date(2026, 10, 28, 12));
    const problems = generateDailyProblems();
    localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
    render(<App />);
    fireEvent.click(screen.getByTestId('daily-challenge-button'));

    const answer = (index: number) => {
      const { val1, operator, val2 } = problems[index];
      fireEvent.change(screen.getByLabelText('Enter your answer'), {
        target: { value: String(computeAnswer(val1, operator, val2)) },
      });
      fireEvent.click(screen.getByTestId('submit'));
    };

    answer(0);
    answer(1);
    answer(2);
    expect(screen.getByText('Nice! +2')).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(400));
    answer(3);
    expect(screen.getByTestId('streak-counter')).toHaveTextContent('×4');
    expect(screen.getByText('Nice! +2')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1599));
    expect(screen.getByText('Nice! +2')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByText('Nice! +2')).not.toBeInTheDocument();

    answer(4);
    expect(screen.getByText('On Fire! +5')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.queryByText('On Fire! +5')).not.toBeInTheDocument();
  } finally {
    vi.useRealTimers();
  }
});

it('shows the missed equation and gives the next problem a fresh set of tries', () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime(new Date(2026, 10, 28, 12));
    const [first, second] = generateDailyProblems();
    localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
    render(<App />);
    fireEvent.click(screen.getByTestId('daily-challenge-button'));
    const miss = () => {
      fireEvent.change(screen.getByLabelText('Enter your answer'), {
        target: { value: '-999' },
      });
      fireEvent.click(screen.getByTestId('submit'));
    };
    miss();
    miss();
    miss();
    const prettyOperator = { '+': '+', '-': '−', '*': '×', '/': '÷' };
    const symbol =
      prettyOperator[first.operator as keyof typeof prettyOperator];
    const missedAnswer = computeAnswer(
      first.val1,
      first.operator as '+' | '-' | '*' | '/',
      first.val2,
    );
    expect(
      screen.getByText(
        `${first.val1} ${symbol} ${first.val2} = ${missedAnswer}`,
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByLabelText('Heart full')).toHaveLength(3);
    expect(document.getElementById('val1')).toHaveTextContent(
      String(second.val1),
    );

    miss();
    expect(screen.getAllByLabelText('Heart full')).toHaveLength(2);
    expect(document.getElementById('val1')).toHaveTextContent(
      String(second.val1),
    );
  } finally {
    vi.useRealTimers();
  }
});

it('completes the daily challenge after exactly ten scheduled equations', () => {
  localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
  const problems = generateDailyProblems();
  const date = getTodayKey();
  render(<App />);
  fireEvent.click(screen.getByTestId('daily-challenge-button'));
  const submit = (value: number) => {
    fireEvent.change(screen.getByLabelText('Enter your answer'), {
      target: { value: String(value) },
    });
    fireEvent.click(screen.getByTestId('submit'));
  };
  problems.forEach(({ val1, operator, val2 }, index) => {
    expect(document.getElementById('val1')).toHaveTextContent(String(val1));
    const actual = computeAnswer(val1, operator, val2);
    if (index === 0 || index === problems.length - 1) {
      for (let tryIndex = 0; tryIndex < 3; tryIndex++) submit(actual + 1);
    } else {
      submit(actual);
    }
  });
  expect(screen.queryByLabelText('Enter your answer')).not.toBeInTheDocument();
  expect(getDailyHistory()[date]).toMatchObject({
    completed: true,
    accuracy: Math.round((8 / 14) * 100),
  });
});

it('clears the wrong-answer shake when the player immediately corrects it', () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date(2026, 10, 28, 12));
    const [first] = generateDailyProblems();
    localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
    render(<App />);
    fireEvent.click(screen.getByTestId('daily-challenge-button'));
    const input = screen.getByLabelText('Enter your answer');
    const animations = () => {
      const values = [];
      for (
        let node: HTMLElement | null = input;
        node;
        node = node.parentElement
      ) {
        values.push(getComputedStyle(node).animationName);
      }
      return values.filter(Boolean);
    };
    const submit = (value: string) => {
      fireEvent.change(input, { target: { value } });
      fireEvent.click(screen.getByTestId('submit'));
    };

    const idle = animations();
    submit('-999');
    expect(animations()).not.toEqual(idle);
    submit(
      String(
        computeAnswer(
          first.val1,
          first.operator as '+' | '-' | '*' | '/',
          first.val2,
        ),
      ),
    );
    expect(animations()).toEqual(idle);
    act(() => vi.advanceTimersByTime(500));
    expect(animations()).toEqual(idle);
  } finally {
    vi.useRealTimers();
  }
});

it('keeps sound and contrast preferences after refreshing', () => {
  localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
  const { unmount } = render(<App />);
  fireEvent.click(screen.getByTestId('daily-challenge-button'));
  fireEvent.click(screen.getByLabelText('Show settings'));
  fireEvent.click(screen.getByLabelText('Mute sound effects'));
  fireEvent.click(screen.getByLabelText('Enable high contrast mode'));
  unmount();

  render(<App />);
  fireEvent.click(screen.getByTestId('daily-challenge-button'));
  fireEvent.click(screen.getByLabelText('Show settings'));
  expect(screen.getByLabelText('Unmute sound effects')).toBeInTheDocument();
  expect(
    screen.getByLabelText('Disable high contrast mode'),
  ).toBeInTheDocument();
});

it('checks each daily multiple-choice answer immediately', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
    const problems = generateDailyProblems();
    render(<App />);
    fireEvent.click(screen.getByTestId('daily-challenge-button'));
    fireEvent.click(screen.getByLabelText('Show settings'));
    fireEvent.click(screen.getByText('Choose', { exact: true }));

    for (const { val1, operator, val2 } of problems.slice(0, 2)) {
      const correct = computeAnswer(
        val1,
        operator as '+' | '-' | '*' | '/',
        val2,
      );
      fireEvent.click(
        screen.getByRole('button', { name: `Answer ${correct}` }),
      );
    }

    const next = problems[2];
    const expected = {
      val1: next.val1,
      val2: next.val2,
      operator: next.operator,
      numOfEnemies: 8,
      answer: '',
    };
    expect(JSON.parse(localStorage.getItem('state')!)).toMatchObject(expected);
    act(() => vi.advanceTimersByTime(150));
    expect(JSON.parse(localStorage.getItem('state')!)).toMatchObject(expected);
  } finally {
    vi.useRealTimers();
  }
});

it('lets a mobile player enter a decimal after selecting Decimal mode', () => {
  const viewport = vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(390);
  try {
    localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
    render(<App />);
    fireEvent.click(screen.getByTestId('free-play-button'));
    expect(screen.queryByLabelText('Decimal point')).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Show settings'));
    fireEvent.click(screen.getByText('Decimal', { exact: true }));

    fireEvent.click(screen.getByRole('button', { name: '1', exact: true }));
    const decimal = screen.getByRole('button', { name: 'Decimal point' });
    fireEvent.click(decimal);
    fireEvent.click(decimal);
    fireEvent.click(screen.getByRole('button', { name: '5', exact: true }));
    expect(screen.getByLabelText('Current answer')).toHaveTextContent('1.5');
  } finally {
    viewport.mockRestore();
  }
});

it.each([
  [
    'ES',
    'Decimal',
    'Negativo',
    'Punto decimal',
    'Borrar último carácter',
    'Signo menos',
    'Enviar respuesta',
    'Enviar',
  ],
  [
    'FR',
    'Décimal',
    'Négatif',
    'Point décimal',
    'Effacer le dernier caractère',
    'Signe moins',
    'Valider la réponse',
    'Valider',
  ],
])(
  'localizes the mobile keypad after selecting %s without changing number entry',
  (
    locale,
    decimalMode,
    negativeMode,
    decimal,
    backspace,
    minus,
    submit,
    submitText,
  ) => {
    const viewport = vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(390);
    try {
      localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
      render(<App />);
      fireEvent.click(screen.getByTestId('free-play-button'));
      fireEvent.click(screen.getByLabelText('Show settings'));
      fireEvent.click(screen.getByText(locale, { exact: true }));

      const pad = within(screen.getByTestId('number-pad'));
      expect(pad.getByRole('button', { name: submit })).toBeInTheDocument();
      fireEvent.click(screen.getByText(decimalMode, { exact: true }));
      expect(pad.getByRole('button', { name: submit })).toHaveTextContent(
        submitText,
      );
      fireEvent.click(pad.getByRole('button', { name: '1', exact: true }));
      fireEvent.click(pad.getByRole('button', { name: decimal }));
      fireEvent.click(pad.getByRole('button', { name: decimal }));
      fireEvent.click(pad.getByRole('button', { name: '5', exact: true }));
      expect(screen.getByLabelText('Current answer')).toHaveTextContent('1.5');
      fireEvent.click(pad.getByRole('button', { name: backspace }));
      expect(screen.getByLabelText('Current answer')).toHaveTextContent(
        /^1\.$/,
      );

      fireEvent.click(screen.getByText(negativeMode, { exact: true }));
      const answer = screen.getByLabelText('Current answer');
      const toggleSign = pad.getByRole('button', { name: minus });
      fireEvent.click(pad.getByRole('button', { name: '1', exact: true }));
      fireEvent.click(toggleSign);
      expect(answer).toHaveTextContent(/^-1$/);
      fireEvent.click(toggleSign);
      expect(answer).toHaveTextContent(/^1$/);
    } finally {
      viewport.mockRestore();
    }
  },
);

it('uses the same translated submit name on desktop', () => {
  localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
  render(<App />);
  fireEvent.click(screen.getByTestId('free-play-button'));
  fireEvent.click(screen.getByLabelText('Show settings'));
  fireEvent.click(screen.getByText('ES', { exact: true }));
  expect(
    screen.getByRole('button', { name: 'Enviar respuesta' }),
  ).toHaveTextContent('Enviar');
});

it('offers the correct choice immediately after changing Free Play difficulty', () => {
  localStorage.setItem(
    'state',
    JSON.stringify({
      hasSeenTutorial: true,
      mode: 'addition',
      difficulty: 'easy',
      modeType: 'wholeNumber',
    }),
  );
  const { container } = render(<App />);
  fireEvent.click(screen.getByTestId('free-play-button'));
  fireEvent.click(screen.getByLabelText('Show settings'));
  fireEvent.click(screen.getByText('Choose', { exact: true }));
  expect(screen.getAllByRole('button', { name: /^Answer / })).toHaveLength(4);

  fireEvent.click(screen.getByText('Hard', { exact: true }));
  const left = Number(container.querySelector('#val1')?.textContent);
  const right = Number(container.querySelector('#val2')?.textContent);
  expect(left).toBeGreaterThanOrEqual(100);
  expect(right).toBeGreaterThanOrEqual(100);
  fireEvent.click(
    screen.getByRole('button', { name: `Answer ${left + right}` }),
  );
  expect(screen.getAllByRole('button', { name: /^Answer / })).toHaveLength(4);
  expect(screen.getAllByTestId('enemies')).toHaveLength(2);
});

it('keeps daily challenge equations fixed while allowing answer preferences', () => {
  localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
  const { container } = render(<App />);
  fireEvent.click(screen.getByTestId('daily-challenge-button'));
  const readEquation = () =>
    ['val1', 'operator', 'val2'].map(
      (id) => container.querySelector(`#${id}`)?.textContent,
    );
  const original = readEquation();
  fireEvent.click(screen.getByLabelText('Show settings'));

  const otherOperation = screen.queryByRole('radio', {
    name: original[1] === '+' ? '−' : '+',
  });
  if (otherOperation) fireEvent.click(otherOperation);
  expect(readEquation()).toEqual(original);

  expect(
    screen.queryByRole('radiogroup', { name: 'Select math operation' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('radiogroup', { name: 'Select difficulty level' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('radiogroup', { name: 'Select number mode' }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('Choose', { exact: true }));

  expect(readEquation()).toEqual(original);
  expect(screen.getAllByRole('button', { name: /^Answer / })).toHaveLength(4);
});

it.each(['Hard', '−', 'Decimal'])(
  'starts the replacement Free Play question cleanly when switching to %s',
  (setting) => {
    localStorage.setItem(
      'state',
      JSON.stringify({
        hasSeenTutorial: true,
        mode: 'addition',
        difficulty: 'easy',
        modeType: 'wholeNumber',
      }),
    );
    render(<App />);
    fireEvent.click(screen.getByTestId('free-play-button'));
    const input = screen.getByLabelText('Enter your answer');
    const miss = () => {
      fireEvent.change(input, { target: { value: '-99999' } });
      fireEvent.click(screen.getByTestId('submit'));
    };
    miss();
    miss();
    expect(screen.getAllByLabelText('Heart full')).toHaveLength(1);
    fireEvent.change(input, { target: { value: '123' } });
    fireEvent.click(screen.getByLabelText('Show settings'));
    fireEvent.click(screen.getByRole('radio', { name: setting }));

    expect(input).toHaveValue('');
    expect(screen.getAllByLabelText('Heart full')).toHaveLength(3);
    const enemiesBefore = screen.getAllByTestId('enemies').length;
    miss();
    expect(screen.getAllByLabelText('Heart full')).toHaveLength(2);
    expect(screen.getAllByTestId('enemies')).toHaveLength(enemiesBefore);
  },
);

it.each([
  [1200, ''],
  [390, ''],
  [1200, '-'],
  [390, '-'],
  [1200, '.'],
  [390, '.'],
  [1200, '-.'],
])('does not score an incomplete typed answer at %ipx (%s)', (width, draft) => {
  const viewport = vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(width);
  try {
    localStorage.setItem(
      'state',
      JSON.stringify({
        hasSeenTutorial: true,
        modeType: draft === '-' ? 'negative' : 'decimal',
      }),
    );
    render(<App />);
    fireEvent.click(screen.getByTestId('free-play-button'));
    const savedEquation = localStorage.getItem('state');
    if (width >= 600) {
      fireEvent.change(screen.getByLabelText('Enter your answer'), {
        target: { value: draft },
      });
    } else if (draft) {
      fireEvent.click(
        screen.getByRole('button', {
          name: draft === '-' ? 'Minus sign' : 'Decimal point',
        }),
      );
    }
    for (let i = 0; i < 3; i++) {
      fireEvent.click(screen.getByRole('button', { name: 'Submit answer' }));
    }
    const gameState = JSON.parse(localStorage.getItem('state')!);
    const previousState = JSON.parse(savedEquation!);
    expect(gameState.numOfEnemies).toBe(previousState.numOfEnemies);
    expect(gameState.val1).toBe(previousState.val1);
    expect(gameState.val2).toBe(previousState.val2);
    expect(gameState.answer).toBe(draft);
  } finally {
    viewport.mockRestore();
  }
});

it.each(['decimal', 'decimals'])(
  'keeps a rounded-to-zero %s division question playable',
  (modeType) => {
    localStorage.setItem(
      'state',
      JSON.stringify({
        hasSeenTutorial: true,
        mode: 'division',
        operator: '/',
        modeType,
      }),
    );
    render(<App />);
    const random = vi
      .spyOn(Math, 'random')
      .mockReturnValueOnce(0.5)
      .mockReturnValueOnce(0.0001);
    try {
      fireEvent.click(screen.getByTestId('free-play-button'));
    } finally {
      random.mockRestore();
    }
    expect(document.getElementById('val1')).toHaveTextContent(/^4$/);
    expect(document.getElementById('val2')).toHaveTextContent(/^0\.01$/);
    fireEvent.click(screen.getByLabelText('Show settings'));
    fireEvent.click(screen.getByText('Choose', { exact: true }));
    const enemies = screen.getAllByTestId('enemies').length;
    fireEvent.click(screen.getByRole('button', { name: 'Answer 400' }));
    expect(screen.getAllByTestId('enemies')).toHaveLength(enemies - 1);
  },
);

it('does not replay enemy defeat effects when toggling sound', () => {
  const playCorrectSound = vi.spyOn(sounds, 'playCorrectSound');
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime(new Date(2026, 10, 28, 12));
    const problems = generateDailyProblems();
    localStorage.setItem(
      'state',
      JSON.stringify({ hasSeenTutorial: true, soundEnabled: true }),
    );
    vi.mocked(confetti).mockClear();
    render(<App />);
    fireEvent.click(screen.getByTestId('daily-challenge-button'));

    const submit = (index: number) => {
      const { val1, operator, val2 } = problems[index];
      fireEvent.change(screen.getByLabelText('Enter your answer'), {
        target: { value: String(computeAnswer(val1, operator, val2)) },
      });
      fireEvent.click(screen.getByTestId('submit'));
    };

    submit(0);
    expect(confetti).toHaveBeenCalledTimes(1);
    expect(playCorrectSound).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByLabelText('Show settings'));
    fireEvent.click(screen.getByLabelText('Mute sound effects'));
    expect(confetti).toHaveBeenCalledTimes(1);
    expect(playCorrectSound).toHaveBeenCalledTimes(1);

    submit(1);
    expect(confetti).toHaveBeenCalledTimes(2);
    expect(playCorrectSound).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByLabelText('Unmute sound effects'));
    expect(confetti).toHaveBeenCalledTimes(2);
    expect(playCorrectSound).toHaveBeenCalledTimes(1);

    submit(2);
    expect(confetti).toHaveBeenCalledTimes(3);
    expect(playCorrectSound).toHaveBeenCalledTimes(2);
  } finally {
    playCorrectSound.mockRestore();
    vi.useRealTimers();
  }
});

it('opens global settings above levels without starting a round', () => {
  localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
  render(<App />);

  fireEvent.click(screen.getByRole('button', { name: 'Show settings' }));
  const languages = screen.getByRole('radiogroup', { name: 'Select language' });
  const dailyButton = screen.getByTestId('daily-challenge-button');
  expect(
    languages.compareDocumentPosition(dailyButton) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(screen.queryByTestId('operation-selector')).not.toBeInTheDocument();
  fireEvent.click(within(languages).getByText('FR'));
  expect(
    screen.getByRole('heading', { name: getTranslations('fr').title }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Mute sound effects' }));
  expect(JSON.parse(localStorage.getItem('state')!)).toMatchObject({
    locale: 'fr',
    soundEnabled: false,
  });
  expect(dailyButton).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Hide settings' }));
  expect(languages).not.toBeInTheDocument();
});

it('restores the answer format after reload and carries it into new rounds', () => {
  localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
  const first = render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Show settings' }));
  fireEvent.click(screen.getByText('Choose', { exact: true }));
  first.unmount();

  const second = render(<App />);
  fireEvent.click(screen.getByTestId('daily-challenge-button'));
  expect(screen.getAllByRole('button', { name: /^Answer / })).toHaveLength(4);
  expect(screen.queryByLabelText('Enter your answer')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Show settings' }));
  fireEvent.click(screen.getByText('Type', { exact: true }));
  second.unmount();

  render(<App />);
  fireEvent.click(screen.getByTestId('free-play-button'));
  expect(screen.getByLabelText('Enter your answer')).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: /^Answer / }),
  ).not.toBeInTheDocument();
});

it('defaults to typing if an older or invalid save has no supported answer format', () => {
  localStorage.setItem(
    'state',
    JSON.stringify({ hasSeenTutorial: true, answerMode: 'unknown' }),
  );
  render(<App />);
  expect(JSON.parse(localStorage.getItem('state')!)).toHaveProperty(
    'answerMode',
    'type',
  );
  fireEvent.click(screen.getByTestId('free-play-button'));
  expect(screen.getByLabelText('Enter your answer')).toBeInTheDocument();
});

it('exposes the checked answer format in the settings radio group', () => {
  localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Show settings' }));

  const formats = within(
    screen.getByRole('radiogroup', { name: 'Select answer mode' }),
  );
  expect(
    formats.getByRole('radio', { name: 'Type', checked: true }),
  ).toBeInTheDocument();
  fireEvent.click(
    formats.getByRole('radio', { name: 'Choose', checked: false }),
  );
  expect(
    formats.getByRole('radio', { name: 'Choose', checked: true }),
  ).toBeInTheDocument();
  expect(
    formats.getByRole('radio', { name: 'Type', checked: false }),
  ).toBeInTheDocument();
});

it('does not identify the correct decimal choice by its number format', () => {
  localStorage.setItem(
    'state',
    JSON.stringify({ hasSeenTutorial: true, modeType: 'decimal' }),
  );
  render(<App />);
  const random = vi
    .spyOn(Math, 'random')
    .mockReturnValueOnce(0.25)
    .mockReturnValueOnce(0.0625);
  try {
    fireEvent.click(screen.getByTestId('free-play-button'));
  } finally {
    random.mockRestore();
  }
  expect(document.getElementById('val1')).toHaveTextContent(/^2$/);
  expect(document.getElementById('val2')).toHaveTextContent(/^0\.5$/);
  fireEvent.click(screen.getByLabelText('Show settings'));
  fireEvent.click(screen.getByRole('radio', { name: 'Choose' }));

  const choices = screen.getAllByRole('button', { name: /^Answer / });
  const values = choices.map((choice) => Number(choice.textContent));
  expect(new Set(values).size).toBe(4);
  expect(
    choices.every((choice) => /^-?\d+\.\d$/.test(choice.textContent ?? '')),
  ).toBe(true);
  expect(
    new Set(choices.map((choice) => choice.textContent?.split('.')[1])).size,
  ).toBe(4);
  const enemies = screen.getAllByTestId('enemies').length;
  fireEvent.click(screen.getByRole('button', { name: 'Answer 2.5' }));
  expect(screen.getAllByTestId('enemies')).toHaveLength(enemies - 1);
});

it('explains how to round typed decimal answers before grading them', () => {
  localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
  render(<App />);
  fireEvent.click(screen.getByTestId('free-play-button'));
  const guidance = 'Round to two decimal places if needed.';
  const answer = screen.getByLabelText('Enter your answer');
  expect(screen.queryByText(guidance)).not.toBeInTheDocument();

  fireEvent.click(screen.getByLabelText('Show settings'));
  fireEvent.click(screen.getByText('÷', { exact: true }));
  const random = vi.spyOn(Math, 'random');
  try {
    random.mockReturnValueOnce(0.125).mockReturnValueOnce(0.375);
    fireEvent.click(screen.getByText('Decimal', { exact: true }));
  } finally {
    random.mockRestore();
  }
  expect(document.getElementById('val1')).toHaveTextContent(/^1$/);
  expect(document.getElementById('val2')).toHaveTextContent(/^3$/);
  expect(screen.getByText(guidance)).toBeVisible();
  expect(answer).toHaveAccessibleDescription(guidance);

  fireEvent.click(screen.getByText('ES', { exact: true }));
  expect(answer).toHaveAccessibleDescription(
    'Redondea a dos decimales si hace falta.',
  );
  const before = JSON.parse(localStorage.getItem('state')!).numOfEnemies;
  fireEvent.change(answer, { target: { value: '0.33' } });
  fireEvent.click(screen.getByTestId('submit'));
  expect(JSON.parse(localStorage.getItem('state')!).numOfEnemies).toBe(
    before - 1,
  );
  fireEvent.click(screen.getByText('Elegir', { exact: true }));
  expect(
    screen.queryByText(getTranslations('es').decimalRounding),
  ).not.toBeInTheDocument();
});

it('celebrates a new win but does not replay it when the level menu reloads', () => {
  const fanfare = vi.spyOn(sounds, 'playVictoryFanfare');
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime(new Date(2026, 11, 9, 12));
    const day = '2026-12-09';
    localStorage.setItem(
      'state',
      JSON.stringify({ hasSeenTutorial: true, soundEnabled: true }),
    );
    const first = render(<App />);
    fireEvent.click(screen.getByTestId('daily-challenge-button'));
    for (const { val1, operator, val2 } of generateDailyProblems()) {
      fireEvent.change(screen.getByLabelText('Enter your answer'), {
        target: { value: String(computeAnswer(val1, operator, val2)) },
      });
      fireEvent.click(screen.getByTestId('submit'));
    }
    expect(fanfare).toHaveBeenCalledTimes(1);
    expect(getDailyHistory()[day]).toMatchObject({
      completed: true,
      accuracy: 100,
    });
    first.unmount();
    // Simulate a saved win from a version that still stored transient state.
    localStorage.setItem(
      'state',
      JSON.stringify({
        ...JSON.parse(localStorage.getItem('state')!),
        won: true,
      }),
    );
    fanfare.mockClear();
    render(<App />);
    expect(screen.getByTestId('free-play-button')).toBeInTheDocument();
    expect(fanfare).not.toHaveBeenCalled();
    expect(getDailyHistory()[day]).toMatchObject({
      completed: true,
      accuracy: 100,
    });
    expect(JSON.parse(localStorage.getItem('state')!)).not.toHaveProperty(
      'won',
    );
  } finally {
    fanfare.mockRestore();
    vi.useRealTimers();
  }
});

it('keeps newer timed and practice records when a stale tab saves a setting', () => {
  const older = {
    hasSeenTutorial: true,
    bestScore: 50,
    practiceBestScore: 20,
    levelProgress: {
      1: {
        levelId: 1,
        completed: true,
        stars: 2,
        bestScore: 50,
        bestAccuracy: 100,
      },
    },
    practiceLevelProgress: {
      1: {
        levelId: 1,
        completed: true,
        stars: 1,
        bestScore: 20,
        bestAccuracy: 70,
      },
    },
  };
  localStorage.setItem('state', JSON.stringify(older));
  const staleTab = render(<App />);

  // A second tab records better results while the original menu remains open.
  const newer = {
    ...older,
    bestScore: 95,
    practiceBestScore: 35,
    levelProgress: {
      1: {
        levelId: 1,
        completed: true,
        stars: 3,
        bestScore: 95,
        bestAccuracy: 100,
      },
      2: {
        levelId: 2,
        completed: true,
        stars: 2,
        bestScore: 40,
        bestAccuracy: 80,
      },
    },
    practiceLevelProgress: {
      1: {
        levelId: 1,
        completed: true,
        stars: 2,
        bestScore: 35,
        bestAccuracy: 90,
      },
    },
  };
  localStorage.setItem('state', JSON.stringify(newer));
  fireEvent.click(screen.getByRole('button', { name: 'Show settings' }));
  fireEvent.click(screen.getByRole('button', { name: 'Mute sound effects' }));

  expect(JSON.parse(localStorage.getItem('state')!)).toMatchObject({
    ...newer,
    soundEnabled: false,
  });

  staleTab.unmount();
  render(<App />);
  fireEvent.click(screen.getByTestId('free-play-button'));
  expect(screen.getByTestId('best-score')).toHaveTextContent('95');
});

it('does not replace a save that became unreadable while playing', () => {
  localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
  render(<App />);

  localStorage.setItem('state', '{invalid record');
  fireEvent.click(screen.getByRole('button', { name: 'Show settings' }));
  fireEvent.click(screen.getByRole('button', { name: 'Mute sound effects' }));

  expect(
    screen.getByRole('button', { name: 'Unmute sound effects' }),
  ).toBeInTheDocument();
  expect(localStorage.getItem('state')).toBe('{invalid record');
});

it('shows an ordered, localized range after two wrong negative-number answers', () => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.4);
  try {
    localStorage.setItem(
      'state',
      JSON.stringify({
        hasSeenTutorial: true,
        practiceMode: true,
        mode: 'multiplication',
        modeType: 'negative',
        operator: '*',
        difficulty: 'easy',
        locale: 'es',
      }),
    );
    render(<App />);
    fireEvent.click(screen.getByTestId('free-play-button'));
    const answer = screen.getByRole('textbox');
    for (let i = 0; i < 2; i++) {
      fireEvent.change(answer, { target: { value: '0' } });
      fireEvent.click(screen.getByTestId('submit'));
    }
    expect(
      screen.getByText('La respuesta está entre -20 y -12.'),
    ).toBeInTheDocument();
  } finally {
    random.mockRestore();
  }
});

it('keeps focus in settings when changing the operation during practice', () => {
  localStorage.setItem(
    'state',
    JSON.stringify({ hasSeenTutorial: true, practiceMode: true }),
  );
  render(<App />);
  fireEvent.click(screen.getByTestId('free-play-button'));
  fireEvent.click(screen.getByLabelText('Show settings'));
  const divide = screen.getByRole('radio', { name: '÷', exact: true });
  divide.focus();
  expect(divide).toHaveFocus();
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.95);
  try {
    fireEvent.click(divide);
  } finally {
    random.mockRestore();
  }
  expect(divide).toHaveFocus();
});
it('tutorialKeyboard focuses Help content and restores the opener on Escape', () => {
  localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
  render(<App />);
  const help = screen.getByRole('button', { name: 'Show tutorial' });
  help.focus();
  fireEvent.click(help);
  const next = screen.getByTestId('tutorial-next');
  expect(next).toHaveFocus();
  fireEvent.keyDown(next, { key: 'Tab' });
  const skip = screen.getByTestId('tutorial-skip');
  expect(skip).toHaveFocus();
  fireEvent.keyDown(skip, { key: 'Tab', shiftKey: true });
  expect(next).toHaveFocus();
  fireEvent.keyDown(next, { key: 'Escape' });
  expect(screen.queryByTestId('tutorial-overlay')).not.toBeInTheDocument();
  expect(help).toHaveFocus();
});

it('rewards each correct boss answer without pretending each hit defeats the boss', () => {
  const playCorrectSound = vi.spyOn(sounds, 'playCorrectSound');
  const playEnemyDefeatSound = vi.spyOn(sounds, 'playEnemyDefeatSound');
  vi.useFakeTimers();
  try {
    localStorage.setItem(
      'state',
      JSON.stringify({
        hasSeenTutorial: true,
        soundEnabled: true,
        levelProgress: {
          1: {
            levelId: 1,
            completed: true,
            stars: 3,
            bestScore: 50,
            bestAccuracy: 100,
          },
          2: {
            levelId: 2,
            completed: true,
            stars: 3,
            bestScore: 50,
            bestAccuracy: 100,
          },
        },
      }),
    );
    vi.mocked(confetti).mockClear();
    render(<App />);
    fireEvent.click(screen.getByTestId('level-3'));
    const submit = () => {
      const val1 = Number(document.getElementById('val1')!.textContent);
      const val2 = Number(document.getElementById('val2')!.textContent);
      fireEvent.change(screen.getByLabelText('Enter your answer'), {
        target: { value: String(val1 + val2) },
      });
      fireEvent.click(screen.getByTestId('submit'));
    };
    expect(screen.getByText('5 / 5')).toBeInTheDocument();
    submit();
    expect(screen.getByText('4 / 5')).toBeInTheDocument();
    expect(playCorrectSound).toHaveBeenCalledTimes(1);
    expect(playEnemyDefeatSound).not.toHaveBeenCalled();
    expect(confetti).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Hero').outerHTML).toContain('hero_attack');
    expect(
      screen.getByText(
        /You got it!|Correct! Amazing!|That's right! Well done!|Perfect! Keep it up!|Nailed it! You're a math star!/,
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mute sound effects' }));
    expect(playCorrectSound).toHaveBeenCalledTimes(1);
    expect(confetti).toHaveBeenCalledTimes(1);
    submit();
    expect(screen.getByText('3 / 5')).toBeInTheDocument();
    expect(playCorrectSound).toHaveBeenCalledTimes(1);
    expect(confetti).toHaveBeenCalledTimes(2);
    fireEvent.click(
      screen.getByRole('button', { name: 'Unmute sound effects' }),
    );
    expect(confetti).toHaveBeenCalledTimes(2);
    submit();
    submit();
    // Queue two presses for the final answer before React commits victory.
    const val1 = Number(document.getElementById('val1')!.textContent);
    const val2 = Number(document.getElementById('val2')!.textContent);
    fireEvent.change(screen.getByLabelText('Enter your answer'), {
      target: { value: String(val1 + val2) },
    });
    const finalSubmit = screen.getByTestId('submit');
    act(() => {
      fireEvent.click(finalSubmit);
      fireEvent.click(finalSubmit);
    });
    expect(screen.getByTestId('score')).toHaveTextContent('Score: 157');
    expect(playCorrectSound).toHaveBeenCalledTimes(4);
    expect(playEnemyDefeatSound).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole('button', { name: 'Play again' }),
    ).toBeInTheDocument();
  } finally {
    playCorrectSound.mockRestore();
    playEnemyDefeatSound.mockRestore();
    vi.useRealTimers();
  }
}, 30000);

it('protects a structured boss level from changing operations or difficulty', () => {
  localStorage.setItem(
    'state',
    JSON.stringify({
      hasSeenTutorial: true,
      levelProgress: {
        2: {
          levelId: 2,
          completed: true,
          stars: 1,
          bestScore: 10,
          bestAccuracy: 100,
        },
      },
    }),
  );
  render(<App />);
  fireEvent.click(screen.getByTestId('level-3'));
  expect(screen.getByText('5 / 5')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Show settings' }));
  expect(
    screen.queryByRole('radiogroup', { name: 'Select math operation' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('radiogroup', { name: 'Select difficulty level' }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole('radiogroup', { name: 'Select number mode' }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByText('Choose', { exact: true }));
  for (let i = 0; i < 5; i++) {
    const left = Number(document.getElementById('val1')!.textContent);
    const right = Number(document.getElementById('val2')!.textContent);
    expect(document.getElementById('operator')).toHaveTextContent('+');
    expect(left).toBeGreaterThanOrEqual(100);
    expect(right).toBeGreaterThanOrEqual(100);
    fireEvent.click(
      screen.getByRole('button', { name: 'Answer ' + (left + right) }),
    );
  }
  expect(
    screen.getByRole('button', { name: 'Play again' }),
  ).toBeInTheDocument();
  const saved = JSON.parse(localStorage.getItem('state')!);
  expect(saved.levelProgress[3]).toMatchObject({
    completed: true,
    bestAccuracy: 100,
  });
});

it('does not reopen the dismissed tutorial after replaying a free battle', () => {
  localStorage.setItem('state', JSON.stringify({ hasSeenTutorial: true }));
  const { unmount } = render(<App />);
  fireEvent.click(screen.getByTestId('free-play-button'));
  for (let i = 0; i < 3; i++) {
    const left = Number(document.getElementById('val1')!.textContent);
    const right = Number(document.getElementById('val2')!.textContent);
    fireEvent.change(screen.getByLabelText('Enter your answer'), {
      target: { value: String(left + right) },
    });
    fireEvent.click(screen.getByTestId('submit'));
  }
  fireEvent.click(screen.getByRole('button', { name: 'Play again' }));
  const saved = JSON.parse(localStorage.getItem('state')!);
  expect(saved.hasSeenTutorial).toBe(true);
  unmount();
  render(<App />);
  expect(screen.queryByTestId('tutorial-overlay')).not.toBeInTheDocument();
});
