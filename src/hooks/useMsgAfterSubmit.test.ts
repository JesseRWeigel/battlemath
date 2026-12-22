import { renderHook, act } from '@testing-library/react';
import { useMsgAfterSubmit } from './useMsgAfterSubmit';
import { MESSAGES } from '../utils/Messages';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useMsgAfterSubmit', () => {
  it('returns empty msg and isErrorMessage false on initial render', () => {
    const { result } = renderHook(() => useMsgAfterSubmit(0, false));
    expect(result.current.msg).toBe('');
    expect(result.current.isErrorMessage).toBe(false);
  });

  it('shows a success message whenever the correct-answer count increases', () => {
    const { result, rerender } = renderHook(
      ({ correct, stored }) => useMsgAfterSubmit(correct, stored),
      { initialProps: { correct: 0, stored: false } },
    );

    rerender({ correct: 1, stored: false });

    // Success is now a random pick from the array
    expect(MESSAGES.ANSWER_SUBMIT.SUCCESS).toContain(result.current.msg);
    expect(result.current.isErrorMessage).toBe(false);
  });

  it('does not show success when the correct-answer count is unchanged', () => {
    const { result, rerender } = renderHook(
      ({ correct, stored }) => useMsgAfterSubmit(correct, stored),
      { initialProps: { correct: 0, stored: false } },
    );

    rerender({ correct: 0, stored: false });

    // Progressive hints handle wrong answers.
    expect(result.current.msg).toBe('');
    expect(result.current.isErrorMessage).toBe(false);
  });

  it('does not show a message when isStoredState is true', () => {
    const { result, rerender } = renderHook(
      ({ correct, stored }) => useMsgAfterSubmit(correct, stored),
      { initialProps: { correct: 0, stored: true } },
    );

    rerender({ correct: 1, stored: true });

    expect(result.current.msg).toBe('');
    expect(result.current.isErrorMessage).toBe(false);
  });

  it('gives every quick new correct answer its full message duration', () => {
    const { result, rerender } = renderHook(
      ({ correct, stored }) => useMsgAfterSubmit(correct, stored),
      { initialProps: { correct: 0, stored: false } },
    );
    rerender({ correct: 1, stored: false });
    act(() => vi.advanceTimersByTime(1000));
    rerender({ correct: 2, stored: false });
    act(() => vi.advanceTimersByTime(500));
    expect(MESSAGES.ANSWER_SUBMIT.SUCCESS).toContain(result.current.msg);
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.msg).toBe('');
  });

  it('clears the message when a new round resets the correct-answer count', () => {
    const { result, rerender } = renderHook(
      ({ correct, stored }) => useMsgAfterSubmit(correct, stored),
      { initialProps: { correct: 0, stored: false } },
    );
    rerender({ correct: 1, stored: false });
    expect(result.current.msg).not.toBe('');
    rerender({ correct: 0, stored: true });
    expect(result.current.msg).toBe('');
  });

  it('auto-clears the message after 1500ms', () => {
    const { result, rerender } = renderHook(
      ({ correct, stored }) => useMsgAfterSubmit(correct, stored),
      { initialProps: { correct: 0, stored: false } },
    );

    rerender({ correct: 1, stored: false });
    expect(MESSAGES.ANSWER_SUBMIT.SUCCESS).toContain(result.current.msg);

    act(() => {
      vi.advanceTimersByTime(1500);
    });

    expect(result.current.msg).toBe('');
    expect(result.current.isErrorMessage).toBe(false);
  });
});
