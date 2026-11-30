import { View } from 'react-native'
import tw from 'twrnc';
import React, { ReactNode } from 'react';

type ScreenComponentProps = {
    children: ReactNode;
    style?: any;
}

const ScreenComponent = ({ children, ...props }: ScreenComponentProps): React.JSX.Element => {
  return (
    <View style={[tw.style('bg-neutral-900 flex-1 items-center justify-center'), props.style]}>
      {children}
    </View>
  )
}

export default ScreenComponent;