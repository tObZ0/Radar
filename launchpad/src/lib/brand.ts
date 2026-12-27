// The one place the product name lives. Override with NEXT_PUBLIC_APP_NAME.
export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || "Trellis";
export const KIND_LABEL = { taxfree: "Tax-free", taxed: "Taxed", fair: "Fair Launch" } as const;
