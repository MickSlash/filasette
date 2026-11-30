function calculateTime(timeValue: string, slice: number = 0, shouldSlice: boolean = false) {
    const timeValueNumber = parseInt(shouldSlice ? timeValue.slice(0, slice) : timeValue);
        if(timeValueNumber >= 60) {
            const timeValueHours = Math.floor(timeValueNumber / 60);
            const timeValueMinutes = timeValueNumber % 60;
            return `${timeValueHours}h ${timeValueMinutes === 0 ? "" : timeValueMinutes + "min"}`;
        } else {
            return `${timeValue}min`;
        }
}

export const convertTime = (time: string) => {
    try{
        const timeArray = time.split(" ");
        const timeValue = timeArray[0];
        if(timeValue.includes("min")) {
            return calculateTime(timeValue, -3, true);
        } else {
            return calculateTime(timeValue, 0, false);
        }
    } catch(err) {
        return time;
    }
}
