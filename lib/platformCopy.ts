import { Platform } from "react-native";

// Words that name the phone's own system, for copy shared by both platforms.
// iOS keeps its text exactly as written; Android gets its own names.

/** The system Settings app, as copy names it: "iOS Settings" / "Android Settings". */
export const SYSTEM_SETTINGS = Platform.OS === "android" ? "Android Settings" : "iOS Settings";
