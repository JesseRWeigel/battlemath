import { useState, useEffect, useRef } from 'react';
import { getRandomSuccessMessage } from '../utils';

const submitMsgInitialState = { isErrorMessage: false, msg: '' };

export const useMsgAfterSubmit = (
  correctAttempts: number,
  isStoredState: boolean,
) => {
  const [submitMsg, setSubmitMsg] = useState(submitMsgInitialState);
  const previousCorrectAttempts = useRef(correctAttempts);

  useEffect(() => {
    const answeredCorrectly = correctAttempts > previousCorrectAttempts.current;
    previousCorrectAttempts.current = correctAttempts;
    if (isStoredState || !answeredCorrectly) {
      setSubmitMsg(submitMsgInitialState);
      return;
    }
    setSubmitMsg({ msg: getRandomSuccessMessage(), isErrorMessage: false });
    const timer = setTimeout(() => setSubmitMsg(submitMsgInitialState), 1500);
    return () => clearTimeout(timer);
  }, [correctAttempts, isStoredState]);

  return submitMsg;
};
