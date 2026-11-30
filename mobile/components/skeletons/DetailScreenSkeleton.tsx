import React from 'react';
import { View, ScrollView, Dimensions } from 'react-native';
import tw from 'twrnc';
import SkeletonLoader from './SkeletonLoader';

const { width: screenWidth } = Dimensions.get('window');

const DetailScreenSkeleton: React.FC = () => {
  return (
    <ScrollView style={tw`flex-1 bg-black`}>
      {/* Header Background Image Skeleton */}
      <SkeletonLoader
        width={screenWidth}
        height={220}
        borderRadius={0}
      />
      
      {/* Content Area */}
      <View style={tw`px-4 -mt-20 z-10`}>
        {/* Poster and Info */}
        <View style={tw`flex-row mb-4`}>
          {/* Poster Skeleton */}
          <SkeletonLoader
            width={120}
            height={180}
            borderRadius={12}
            style={tw`mr-4`}
          />
          
          {/* Info Column */}
          <View style={tw`flex-1 pt-12`}>
            {/* Title */}
            <SkeletonLoader
              width="90%"
              height={28}
              borderRadius={6}
              style={tw`mb-2`}
            />
            
            {/* Rating */}
            <SkeletonLoader
              width="60%"
              height={16}
              borderRadius={4}
              style={tw`mb-2`}
            />
            
            {/* Year and Duration */}
            <SkeletonLoader
              width="70%"
              height={14}
              borderRadius={4}
              style={tw`mb-3`}
            />
            
            {/* Genres */}
            <View style={tw`flex-row mb-3`}>
              <SkeletonLoader
                width={60}
                height={24}
                borderRadius={12}
                style={tw`mr-2`}
              />
              <SkeletonLoader
                width={70}
                height={24}
                borderRadius={12}
                style={tw`mr-2`}
              />
              <SkeletonLoader
                width={50}
                height={24}
                borderRadius={12}
              />
            </View>
          </View>
        </View>
        
        {/* Action Buttons */}
        <View style={tw`flex-row justify-between mb-4`}>
          <SkeletonLoader
            width={100}
            height={40}
            borderRadius={20}
          />
          <SkeletonLoader
            width={100}
            height={40}
            borderRadius={20}
          />
          <SkeletonLoader
            width={100}
            height={40}
            borderRadius={20}
          />
        </View>
        
        {/* Description */}
        <View style={tw`mb-4`}>
          <SkeletonLoader
            width={80}
            height={20}
            borderRadius={4}
            style={tw`mb-2`}
          />
          <SkeletonLoader
            width="100%"
            height={16}
            borderRadius={4}
            style={tw`mb-1`}
          />
          <SkeletonLoader
            width="100%"
            height={16}
            borderRadius={4}
            style={tw`mb-1`}
          />
          <SkeletonLoader
            width="80%"
            height={16}
            borderRadius={4}
          />
        </View>
        
        {/* Episodes Section */}
        <View style={tw`mb-4`}>
          <SkeletonLoader
            width={100}
            height={20}
            borderRadius={4}
            style={tw`mb-3`}
          />
          
          {/* Episode List */}
          {Array.from({ length: 3 }).map((_, index) => (
            <View key={index} style={tw`flex-row mb-3 p-3 bg-gray-800 rounded-lg`}>
              <SkeletonLoader
                width={60}
                height={40}
                borderRadius={8}
                style={tw`mr-3`}
              />
              <View style={tw`flex-1`}>
                <SkeletonLoader
                  width="80%"
                  height={16}
                  borderRadius={4}
                  style={tw`mb-1`}
                />
                <SkeletonLoader
                  width="60%"
                  height={14}
                  borderRadius={4}
                />
              </View>
            </View>
          ))}
        </View>
      </View>
    </ScrollView>
  );
};

export default DetailScreenSkeleton;