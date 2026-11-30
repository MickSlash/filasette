import React, { useEffect, useState } from 'react';
import { ViewStyle } from 'react-native';
import AnimatedView from './AnimatedView';

interface AnimatePresenceProps {
  children: React.ReactNode;
  mode?: 'wait' | 'popLayout';
}

const AnimatePresence = ({ children, mode = 'wait' }: AnimatePresenceProps) => {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (children) {
      setIsVisible(true);
    } else {
      setIsVisible(false);
    }
  }, [children]);

  if (!children) {
    return null;
  }

  // If the child is already an AnimatedView, just render it
  if (React.isValidElement(children)) {
    return <>{children}</>;
  }

  return (
    <AnimatedView
      from={{ opacity: 0 }}
      animate={{ opacity: isVisible ? 1 : 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 300 }}
    >
      {children}
    </AnimatedView>
  );
};

export default AnimatePresence;