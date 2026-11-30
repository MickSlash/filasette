import React from 'react';
import { View, ScrollView } from 'react-native';
import tw from 'twrnc';
import SkeletonLoader from './SkeletonLoader';
import MediaCardSkeleton from './MediaCardSkeleton';

interface MediaListSkeletonProps {
  showTitle?: boolean;
  numberOfCards?: number;
  cardWidth?: number;
  cardHeight?: number;
}

const MediaListSkeleton: React.FC<MediaListSkeletonProps> = ({
  showTitle = true,
  numberOfCards = 5,
  cardWidth = 140,
  cardHeight = 200,
}) => {
  return (
    <View style={tw`my-4`}>
      {/* Section Title Skeleton */}
      {showTitle && (
        <View style={tw`px-4 mb-3`}>
          <SkeletonLoader
            width={150}
            height={24}
            borderRadius={6}
          />
        </View>
      )}
      
      {/* Horizontal ScrollView with Cards */}
      <ScrollView 
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={tw`px-4`}
      >
        {Array.from({ length: numberOfCards }).map((_, index) => (
          <MediaCardSkeleton
            key={index}
            showTitle={true}
            showRating={false}
            cardWidth={cardWidth}
            cardHeight={cardHeight}
          />
        ))}
      </ScrollView>
    </View>
  );
};

export default MediaListSkeleton;