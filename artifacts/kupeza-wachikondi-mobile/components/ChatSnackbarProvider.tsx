import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ChatSnackbar } from '@/components/ui';

type ChatSnackbarContextValue = {
  message: string;
  showSnackbar: (message: string) => void;
};

const ChatSnackbarContext = createContext<ChatSnackbarContextValue | null>(null);

export function ChatSnackbarProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showSnackbar = useCallback((nextMessage: string) => {
    setMessage(nextMessage);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      setMessage('');
    }, 4_000);
  }, []);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  return (
    <ChatSnackbarContext.Provider value={{ message, showSnackbar }}>
      {children}
    </ChatSnackbarContext.Provider>
  );
}

function useChatSnackbarContext() {
  const context = useContext(ChatSnackbarContext);
  if (!context) {
    throw new Error('Chat snackbar must be used within ChatSnackbarProvider.');
  }
  return context;
}

export function useChatSnackbar() {
  return useChatSnackbarContext().showSnackbar;
}

export function ChatSnackbarHost() {
  const { message } = useChatSnackbarContext();
  return <ChatSnackbar visible={Boolean(message)} message={message} />;
}
