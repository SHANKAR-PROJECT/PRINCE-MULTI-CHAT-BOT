export declare enum BinaryToken {
    ListEmpty = 0,
    Dictionary0 = 236,
    Dictionary1 = 237,
    Dictionary2 = 238,
    Dictionary3 = 239,
    InteropJID = 245,
    FBJID = 246,
    ADJID = 247,
    List8 = 248,
    List16 = 249,
    JIDPair = 250,
    Hex8 = 251,
    Binary8 = 252,
    Binary20 = 253,
    Binary32 = 254,
    Nibble8 = 255
}
export declare const SingleByteTokens: string[];
export declare const DoubleByteTokens: string[][];
export declare const TokenToIndex: Record<string, number>;
export declare const DoubleTokenToIndex: Record<string, {
    dict: number;
    index: number;
}>;
//# sourceMappingURL=tokens.d.ts.map