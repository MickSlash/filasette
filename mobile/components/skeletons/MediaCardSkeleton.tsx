import React from 'react';
import { View } from 'react-native';
import tw from 'twrnc';
import SkeletonLoader from './SkeletonLoader';

interface MediaCardSkeletonProps {
  showTitle?: boolean;
  showRating?: boolean;
  cardWidth?: number;
  cardHeight?: number;
}

const MediaCardSkeleton: React.FC<MediaCardSkeletonProps> = ({
  showTitle = true,
  showRating = false,
  cardWidth = 140,
  cardHeight = 200,
}) => {
  return (
    <View style={tw`mr-4`}>
      {/* Poster Image Skeleton */}
      <SkeletonLoader
        width={cardWidth}
        height={cardHeight}
        borderRadius={12}
        style={tw`mb-2`}
      />
      
      {/* Title Skeleton */}
      {showTitle && (
        <SkeletonLoader
          width={cardWidth * 0.9}
          height={16}
          borderRadius={4}
          style={tw`mb-1`}
        />
      )}
      
      {/* Rating Skeleton */}
      {showRating && (
        <SkeletonLoader
          width={cardWidth * 0.6}
          height={12}
          borderRadius={4}
        />
      )}
    </View>
  );
};

export default MediaCardSkeleton;