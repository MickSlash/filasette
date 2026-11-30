import { useState } from "react";

type RetryImageDownloadResult = {
  imageKey: string;
  retryCounter: number;
};

const useImageRetry = (): {
  retryImageDownload: () => RetryImageDownloadResult | undefined;
  imageKey: string;
} => {
  const [retryCounter, setRetryCounter] = useState(0);
  const maxRetryCounter: number = 3;

  const retryImageDownload = () => {
    if (retryCounter > maxRetryCounter) {
      return;
    }
    setRetryCounter(retryCounter + 1);
    console.log(`retry ${retryCounter}`);
    return {
      imageKey: `image-${retryCounter}`,
      retryCounter: retryCounter
    };
  };

  const imageKey = `image-${retryCounter}`;

  return { retryImageDownload, imageKey };
};

export default useImageRetry;