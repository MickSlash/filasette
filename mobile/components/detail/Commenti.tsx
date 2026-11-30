import React from 'react';
import { View, Text, Pressable, Platform, ScrollView, SafeAreaView, Animated, Image as RNImage } from "react-native";
import { TextInput as RNGHTextInput } from 'react-native-gesture-handler';
import { KeyboardAwareScrollView, KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { Commenti } from "../../types/types";
import tw from "twrnc";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useCallback, useRef, useState, useMemo, memo, useEffect } from "react";
import {
  BottomSheetModal,
  BottomSheetScrollView,
  BottomSheetTextInput,
} from "@gorhom/bottom-sheet";
import { format, parseISO, differenceInMonths, differenceInYears, differenceInDays } from 'date-fns';
import { useAuth } from "../../auth/useAuth";
import { useDeleteUpdateCommentMutation, usePostCommentMutation } from "../../hooks/useComment";
import { Image as ExpoImage } from 'expo-image';

// Bordo del profilo: l'URL si usa così com'è
const getAnimatedBorderUri = (borderUrl?: string) => {
  if (!borderUrl) return undefined;
  return borderUrl;
};

interface Props {
  commenti?: Commenti[];
  absolute_url: string;
}

const CommentiComponent = ({ commenti, absolute_url }: Props) => {
  if (!commenti || !absolute_url) return null;

  // bottom sheet
  const bottomSheetRef = useRef<BottomSheetModal>(null);
  const textInputRef = useRef<RNGHTextInput>(null);
  const [isExpanded, setIsExpanded] = useState<{ [key: number]: boolean }>({});
  const [memoizedData, setMemoizedData] = useState<Commenti[]>(commenti);
  const [errorComment, setErrorComment] = useState<string>("");

  // hooks
  const { mutateAsync, isPending, isError, isSuccess, data } = usePostCommentMutation(absolute_url);
  const { mutateAsync: deleteComment, isPending: isPendingDelete, isError: isErrorDelete, isSuccess: isSuccessDelete} = useDeleteUpdateCommentMutation(absolute_url, "REMOVE");
  const { mutateAsync: updateComment, isPending: isPendingUpdate, isError: isErrorUpdate, isSuccess: isSuccessUpdate} = useDeleteUpdateCommentMutation(absolute_url, "UPDATE");

  // state
  const [comment, setComment] = useState<string>("");
  const [updatingCommentId, setUpdatingCommentId] = useState<number>(0);;
  const [isUpdating, setIsUpdating] = useState<boolean>(false);
  const [isBottomSheetReady, setIsBottomSheetReady] = useState(false);

  // user auth
  const { user } = useAuth();

  // Animazioni
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.9)).current;
  const buttonScale = useRef(new Animated.Value(1)).current;
  const inputScale = useRef(new Animated.Value(1)).current;
  const commentScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 8,
        tension: 40,
        useNativeDriver: true,
      }),
    ]).start();
  }, []);

  const handleButtonPress = (callback: () => void) => {
    Animated.sequence([
      Animated.timing(buttonScale, {
        toValue: 0.95,
        duration: 100,
        useNativeDriver: true,
      }),
      Animated.spring(buttonScale, {
        toValue: 1,
        friction: 3,
        tension: 40,
        useNativeDriver: true,
      }),
    ]).start();
    callback();
  };

  const handleInputFocus = () => {
    Animated.spring(inputScale, {
      toValue: 1.02,
      friction: 3,
      tension: 40,
      useNativeDriver: true,
    }).start();
  };

  const handleInputBlur = () => {
    Animated.spring(inputScale, {
      toValue: 1,
      friction: 3,
      tension: 40,
      useNativeDriver: true,
    }).start();
  };

  const handleCommentPress = () => {
    Animated.sequence([
      Animated.timing(commentScale, {
        toValue: 0.98,
        duration: 100,
        useNativeDriver: true,
      }),
      Animated.spring(commentScale, {
        toValue: 1,
        friction: 3,
        tension: 40,
        useNativeDriver: true,
      }),
    ]).start();
  };

  // Date formatting
  const formatDate = (date: string) => {
    const parsedDate = parseISO(date);
    const months = differenceInMonths(Date.now(), parsedDate);
    const years = differenceInYears(Date.now(), parsedDate);
    const days = differenceInDays(Date.now(), parsedDate);
    if (years > 0) {
      return `${years} ${years > 1 ? "anni" : "anno"} fa`;
    } else if (months > 0) {
      return `${months} ${months > 1 ? "mesi" : "mese"} fa`;
    } else if (days > 0) {
      return `${days} ${days > 1 ? "giorni" : "giorno"} fa`;
    } else {
      return format(parsedDate, 'dd/MM/yyyy');
    }
  }

  // variables
  const snapPoints = useMemo(() => ["50%", "85%", "100%"], []);

  // callbacks
  const handlePresentModalPress = useCallback(() => {
    bottomSheetRef.current?.present();
  }, []);

  const handleSheetChanges = useCallback((index: number) => {
    if (index === -1) {
      if (comment) setComment("");
      if (updatingCommentId) setUpdatingCommentId(0);
      if (errorComment) setErrorComment("");  
      if (isUpdating) setIsUpdating(false);
    } 
  }
  , [comment, updatingCommentId, errorComment, isUpdating]);  

  const toggleExpansion = useCallback((commentId: number) => {
    setIsExpanded((prev) => ({
      ...prev,
      [commentId]: !prev[commentId], // Toggle the expansion state of the clicked comment
    }));
  }, []);

  // form
  const handleFormSubmit = async () => {
    if (!comment.trim()) return;
    
    setIsUpdating(false);
    textInputRef.current?.clear();
    try {
      const response = await mutateAsync({ commento: comment });
      setMemoizedData(prevData => [{
        commento: comment,
        utente: user!,
        data_commento: new Date().toISOString(),
        id: response?.id ?? commenti.length + 1,
        media: response?.media ?? commenti[0].media
      }, ...prevData]);
      setComment("");
    } catch (err: any) {
      setErrorComment(err.response?.data?.message);
    }
  };

  const handleDelete = async (commentId: number) => {
    try {
      await deleteComment({
        commento: "",
        pk: commentId
      });
      // Aggiorna lo stato solo dopo la risposta positiva dell'API
      setMemoizedData(prevData => prevData.filter(comment => comment.id !== commentId));
    } catch (err: any) {
      setErrorComment(err.response?.data?.message);
    }
  };

  const handleUpdate = async () => {
    if (!comment.trim()) return;
    
    try {
      await updateComment({
        commento: comment,
        pk: updatingCommentId
      });
      
      setMemoizedData(prevData => 
        prevData.map(oldComment => 
          oldComment.id === updatingCommentId 
            ? { ...oldComment, commento: comment }
            : oldComment
        )
      );
      
      setUpdatingCommentId(0);
      setIsUpdating(false);
      setComment("");
      textInputRef.current?.clear();
    } catch (err: any) {
      setErrorComment(err.response?.data?.message);
    }
  };

  const resolveBorderUri = useMemo(() => {
    const cache = new Map<string, string | undefined>();
    return (uri?: string) => {
      if (!uri) return undefined;
      if (cache.has(uri)) {
        return cache.get(uri);
      }
      const resolved = getAnimatedBorderUri(uri);
      cache.set(uri, resolved);
      return resolved;
    };
  }, []);

  return (
    <>
      <Pressable onPress={handlePresentModalPress} style={tw`px-4 py-5`}>
        <Animated.View
          style={[
            tw`w-full p-2 flex-row items-center border-2 border-l-0 border-r-0 border-t-gray-400 border-b-gray-400`,
            {
              opacity: fadeAnim,
              transform: [{ scale: scaleAnim }],
            },
          ]}
        >
          <MaterialCommunityIcons
            style={tw`mr-2`}
            name="comment-text-multiple"
            size={24}
            color="white"
          />
          <Text style={tw`text-neutral-50 text-2xl font-bold uppercase`}>
            Commenti
          </Text>
        </Animated.View>
      </Pressable>
      <BottomSheetModal
        enableOverDrag={true}
        backgroundStyle={{ backgroundColor: "black" }}
        enablePanDownToClose={true}
        handleIndicatorStyle={{ backgroundColor: "white" }}
        ref={bottomSheetRef}
        index={2}
        snapPoints={snapPoints}
        onChange={handleSheetChanges}
        keyboardBehavior="interactive"
        keyboardBlurBehavior="restore"
        android_keyboardInputMode="adjustResize"
        enableDynamicSizing={false}
        containerStyle={{ paddingTop: 0 }}
        style={{ paddingTop: 0 }}
      >
          <BottomSheetScrollView contentContainerStyle={tw`flex-grow items-center pb-20`}>
          <Text style={tw`text-white text-2xl uppercase font-bold`}>
            Commenti
          </Text>
          <View style={tw`w-full items-center px-4`}>
            {memoizedData.map((commento, index) => (
              <Animated.View
                style={[
                  tw`w-full my-4 p-4 border-2 border-b-gray-500 border-opacity-30 pb-10`,
                  {
                    opacity: fadeAnim,
                    transform: [
                      { scale: commentScale },
                      { translateY: fadeAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [50, 0]
                      })}
                    ],
                  },
                ]}
                key={commento.id}
              >
                <View style={tw`flex-row items-center mb-4`}>
                  <View style={tw`relative mr-4 w-22 h-22 justify-center items-center`}>
                    <RNImage
                      key={`avatar-${commento.id}-${commento.utente}`}
                      source={{ uri: commento.utente.immagine_profilo }}
                      style={tw.style(`w-18 h-18 rounded-lg`, {
                        resizeMode: 'cover'
                      })}
                    />
                    {commento.utente.bordo_profilo && (
                      <ExpoImage
                        key={`border-${commento.id}-${commento.utente}`}
                        source={{
                          uri: resolveBorderUri(commento.utente.bordo_profilo),
                        }}
                        style={tw`absolute inset-0 w-22 h-22`}
                        contentFit="contain"
                        transition={200}
                        cachePolicy="none"
                      />
                    )}
                  </View>
                  <View style={tw`flex-1 flex-col`}>
                    <Text
                      style={tw.style(`text-white text-2xl font-bold`, {
                        fontFamily: "Inter_800ExtraBold",
                      })}
                    >
                      {commento.utente.user}
                    </Text>
                    <Text
                      ellipsizeMode="tail"
                      numberOfLines={1}
                      style={tw.style(`text-neutral-600 text-base`, {
                        fontFamily: "Inter_800ExtraBold",
                      })}
                    >
                      {formatDate(commento.data_commento)}
                    </Text>
                  </View>
                </View>
                <Pressable onPress={() => toggleExpansion(commento.id)}>
                  <Text
                    numberOfLines={isExpanded[commento.id] ? undefined : 4}
                    ellipsizeMode="tail"
                    style={tw.style(`text-white text-base tracking-wider py-3`, {
                      fontFamily: "Inter_700Bold",
                    })}
                  >
                    {commento.commento}
                  </Text>
                </Pressable>
                {user?.user === commento.utente.user && (
                  <View style={tw`flex-row justify-end mt-2`}>
                    <Pressable 
                      style={tw`bg-zinc-700 bg-opacity-40 p-2 rounded-full justify-center items-center`} 
                      onPress={() => handleDelete(commento.id)}
                    >
                      <MaterialCommunityIcons
                        style={tw`text-red-500`}
                        name="delete"
                        size={24}
                        color="white"
                      />
                    </Pressable>
                    <Pressable 
                      style={tw`ml-2 bg-zinc-700 bg-opacity-40 p-2 rounded-full justify-center items-center`} 
                      onPress={() => {
                        setIsUpdating(true);
                        setUpdatingCommentId(commento.id);
                        setComment(commento.commento);
                        textInputRef.current?.focus();
                      }}
                    >
                      <MaterialCommunityIcons
                        name="pencil"
                        size={24}
                        color="white"
                      />
                    </Pressable>
                  </View>
                )}
              </Animated.View>
            ))}
          </View>
          </BottomSheetScrollView>
          
          {/* Footer fisso per input commenti with platform-specific keyboard awareness */}
          {Platform.OS === 'ios' ? (
            <KeyboardAvoidingView
              behavior="padding"
              keyboardVerticalOffset={50}
              style={tw`flex-grow-0`}
            >
              <Animated.View 
                style={[
                  tw`w-full bg-black border-t border-gray-700`,
                  {
                    opacity: fadeAnim,
                    transform: [
                      { scale: inputScale },
                      { translateY: fadeAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [100, 0]
                      })}
                    ]
                  }
                ]}
              >
                <View style={tw`w-full flex-row items-center px-4 pt-4 pb-10`}>
                  <RNImage
                    source={{ uri: user?.immagine_profilo }}
                    style={tw.style(`w-15 h-15 mr-4 rounded-full`, {
                      resizeMode: 'cover'
                    })}
                  />
                  <View style={tw`flex-1 flex-row items-center`}>
                    <BottomSheetTextInput
                      editable={isPending ? false : true}
                      multiline
                      ref={textInputRef}
                      defaultValue={comment}
                      onChangeText={(text) => setComment(text)}
                      onFocus={handleInputFocus}
                      onBlur={handleInputBlur}
                      style={tw`flex-1 text-white px-4 py-3 border border-gray-600 rounded-lg bg-gray-800 max-h-24`}
                      placeholder={isUpdating ? "Modifica il commento..." : "Scrivi un commento..."}
                      placeholderTextColor="gray"
                      autoCorrect={false}
                      autoCapitalize="none"
                      spellCheck={false}
                    />
                    <Pressable 
                      onPress={isUpdating ? handleUpdate : handleFormSubmit}
                      style={[
                        tw`ml-3 p-3 rounded-full`,
                        comment.trim() ? tw`bg-blue-500` : tw`bg-gray-600`
                      ]}
                      disabled={!comment.trim()}
                    >
                      <MaterialCommunityIcons
                        name="send"
                        size={20}
                        color="white"
                      />
                    </Pressable>
                  </View>
                </View>
              </Animated.View>
            </KeyboardAvoidingView>
          ) : (
            <KeyboardAwareScrollView
              bottomOffset={20}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={tw`flex-grow-0`}
              style={tw`flex-grow-0`}
            >
              <Animated.View 
                style={[
                  tw`w-full bg-black border-t border-gray-700`,
                  {
                    opacity: fadeAnim,
                    transform: [
                      { scale: inputScale },
                      { translateY: fadeAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [100, 0]
                      })}
                    ]
                  }
                ]}
              >
                <View style={tw`w-full flex-row items-center px-4 pt-4 pb-10`}>
                  <RNImage
                    source={{ uri: user?.immagine_profilo }}
                    style={tw.style(`w-15 h-15 mr-4 rounded-full`, {
                      resizeMode: 'cover'
                    })}
                  />
                  <View style={tw`flex-1 flex-row items-center`}>
                    <BottomSheetTextInput
                      editable={isPending ? false : true}
                      multiline
                      ref={textInputRef}
                      defaultValue={comment}
                      onChangeText={(text) => setComment(text)}
                      onFocus={handleInputFocus}
                      onBlur={handleInputBlur}
                      style={tw`flex-1 text-white px-4 py-3 border border-gray-600 rounded-lg bg-gray-800 max-h-24`}
                      placeholder={isUpdating ? "Modifica il commento..." : "Scrivi un commento..."}
                      placeholderTextColor="gray"
                      autoCorrect={false}
                      autoCapitalize="none"
                      spellCheck={false}
                    />
                    <Pressable 
                      onPress={isUpdating ? handleUpdate : handleFormSubmit}
                      style={[
                        tw`ml-3 p-3 rounded-full`,
                        comment.trim() ? tw`bg-blue-500` : tw`bg-gray-600`
                      ]}
                      disabled={!comment.trim()}
                    >
                      <MaterialCommunityIcons
                        name="send"
                        size={20}
                        color="white"
                      />
                    </Pressable>
                  </View>
                </View>
              </Animated.View>
            </KeyboardAwareScrollView>
          )}
      </BottomSheetModal>
    </>
  );
};

export default memo(CommentiComponent);
