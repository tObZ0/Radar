// Fictional projects for demo mode. None of these exist.
export interface Example {
  name: string; symbol: string; description: string; kind: "taxfree" | "taxed" | "fair"; quote: string; progress: number; ageHours: number;
  buyTax?: number; sellTax?: number; maxShares?: number; updates?: string[];
}
export const EXAMPLES: Example[] = [
  { name: "Harbor Grid", symbol: "HRBR", kind: "taxed", quote: "OKB", progress: 100, ageHours: 160, buyTax: 2, sellTax: 3, description: "Shared battery storage for small ports. Token holders vote on which docks are fitted next and receive a part of pool tax in OKB.", updates: ["Pilot dock survey finished. The full report is linked from the project site.", "Storage controller firmware v0.4 passed bench tests."] },
  { name: "Northwind Metering", symbol: "NWND", kind: "taxfree", quote: "OKB", progress: 100, ageHours: 190, description: "Open hardware for measuring output from community wind turbines, with signed readings that any app can check.", updates: ["Second production batch of meters is in assembly."] },
  { name: "Cedar Ledger", symbol: "CEDAR", kind: "taxed", quote: "NVDAx", progress: 100, ageHours: 140, buyTax: 1, sellTax: 1, description: "Bookkeeping tools for co-operatives that want shared, auditable accounts without a central host." },
  { name: "Tidewater Freight", symbol: "TIDE", kind: "taxfree", quote: "OKB", progress: 91, ageHours: 70, description: "Booking and settlement for short-sea freight. Carriers post capacity and shippers pay on proof of delivery.", updates: ["Two more carriers joined the test programme."] },
  { name: "Lumen Archive", symbol: "LUMEN", kind: "fair", quote: "OKB", progress: 84, ageHours: 52, maxShares: 60, description: "Long-term storage for museum image collections, with funding decisions made by token holders." },
  { name: "Quarry Compute", symbol: "QRRY", kind: "taxed", quote: "NVDAx", progress: 77, ageHours: 60, buyTax: 3, sellTax: 5, description: "A marketplace for idle workstation GPUs. Render and simulation jobs are matched to nearby machines." },
  { name: "Fieldnote", symbol: "FNOTE", kind: "taxfree", quote: "SPYx", progress: 72, ageHours: 44, description: "Offline-first data collection for environmental researchers, with verifiable timestamps on every record." },
  { name: "Mosaic Credit", symbol: "MOSC", kind: "fair", quote: "TSLAx", progress: 58, ageHours: 36, maxShares: 100, description: "Invoice financing for independent repair shops, priced by a transparent, published scoring model." },
  { name: "Riverbend Water", symbol: "RVBD", kind: "taxed", quote: "OKB", progress: 49, ageHours: 40, buyTax: 2, sellTax: 2, description: "Leak detection for village water networks. Sensor data is public and maintenance bounties are paid on completion." },
  { name: "Atlas Transit", symbol: "ATLS", kind: "taxfree", quote: "OKB", progress: 41, ageHours: 28, description: "Open timetable and occupancy data for regional buses, maintained by riders and operators together." },
  { name: "Kiln Works", symbol: "KILN", kind: "taxfree", quote: "TSLAx", progress: 33, ageHours: 20, description: "Shared electric kilns for ceramic studios, with booking, energy accounting and maintenance in one place." },
  { name: "Parallax Maps", symbol: "PRLX", kind: "fair", quote: "OKB", progress: 26, ageHours: 15, description: "Street-level survey data gathered by couriers and licensed to city planners." },
  { name: "Greenway Seeds", symbol: "GRNW", kind: "taxed", quote: "SPYx", progress: 17, ageHours: 9, buyTax: 1, sellTax: 2, description: "A seed library network that tracks provenance and germination results for heritage crops." },
  { name: "Signal Foundry", symbol: "SGNL", kind: "taxfree", quote: "OKB", progress: 8, ageHours: 4, description: "Reference designs and test tools for low-power radio devices, released under open licences." },
];
