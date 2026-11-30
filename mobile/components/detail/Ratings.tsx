import { View, Text } from 'react-native';
import tw from 'twrnc';

type Props = {
    voto: number | undefined;
}

const Ratings = ({ voto }: Props) => {
    if (!voto) return null;
    
    let rating_colors = "";

    if (voto >= 0 && voto <= 4) {
        rating_colors = "border-red-800 bg-red-500";
    } else if (voto >= 4.1 && voto <= 5.9) {
        rating_colors = "border-yellow-800 bg-yellow-500";
    } else if (voto >= 6 && voto <= 7.9) {
        rating_colors = "border-green-600 bg-green-400";
    } else if (voto >= 8 && voto <= 10) {
        rating_colors = "border-green-700 bg-green-600";
    }

    return (
        <View style={tw`absolute -bottom-3 right-1 `}>
            <View style={tw `flex-col text-base w-18 h-18 border-4 ${rating_colors} rounded-full `}>
                <View style={tw `flex-col w-full h-full items-center justify-center`}>
                <Text style={tw `text-[#E7EFFF] font-bold text-2xl`}>{voto}</Text>
                </View>
            </View>
        </View>
    );
}

export default Ratings;