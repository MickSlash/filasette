const CleanKey = (key: string) => {
    return key.replace(/\s+/g, '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
}

export default CleanKey;