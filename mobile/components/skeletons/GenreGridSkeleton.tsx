import React from 'react';
import { View, ScrollView } from 'react-native';
import tw from 'twrnc';
import SkeletonLoader from './SkeletonLoader';

interface GenreGridSkeletonProps {
  numberOfGenres?: number;
}

const GenreGridSkeleton: React.FC<GenreGridSkeletonProps> = ({
  numberOfGenres = 6,
}) => {
  return (
    <View style={tw`my-4`}>
      {/* Section Title Skeleton */}
      <View style={tw`px-4 mb-3`}>
        <SkeletonLoader
          width={120}
          height={24}
          borderRadius={6}
        />
      </View>
      
      {/* Horizontal ScrollView with Genre Cards */}
      <ScrollView 
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={tw`px-4`}
      >
        {Array.from({ length: numberOfGenres }).map((_, index) => (
          <View key={index} style={tw`mr-5`}>
            <SkeletonLoader
              width={250}
              height={140}
              borderRadius={12}
            />
          </View>
        ))}
      </ScrollView>
    </View>
  );
};

export default GenreGridSkeleton;