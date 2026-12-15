import { describe, it, expect, vi, beforeEach } from "vitest";

const native = vi.hoisted(() => ({
  notifications: { getPermissionsAsync: vi.fn(), requestPermissionsAsync: vi.fn() },
  photos: { getPermissionsAsync: vi.fn(), requestPermissionsAsync: vi.fn() },
  camera: { requestCameraPermissionsAsync: vi.fn() },
  alert: vi.fn(),
  openSettings: vi.fn(),
}));
vi.mock("expo-notifications", () => native.notifications);
vi.mock("expo-media-library/legacy", () => native.photos);
vi.mock("expo-image-picker", () => native.camera);
vi.mock("react-native", () => ({ Alert: { alert: native.alert }, Linking: { openSettings: native.openSettings } }));

const { combineAccess, ensureCameraAccess, notificationAccess, photosAccess, requestNotificationAccess, toAccess } =
  await import("../permissions");

beforeEach(() => vi.clearAllMocks());

describe("toAccess", () => {
  it("reads Expo's and MusicKit's words alike", () => {
    expect(toAccess("granted")).toBe("granted");
    expect(toAccess("authorized")).toBe("granted");
    expect(toAccess("undetermined")).toBe("undetermined");
    expect(toAccess("notDetermined")).toBe("undetermined");
    expect(toAccess("denied")).toBe("denied");
    expect(toAccess("restricted")).toBe("denied");
    expect(toAccess(undefined)).toBe("denied");
  });
});

describe("combineAccess", () => {
  it("any: one granted is enough (Last week)", () => {
    expect(combineAccess(["granted", "denied"], "any")).toBe("granted");
    expect(combineAccess(["denied", "granted"], "any")).toBe("granted");
    expect(combineAccess(["undetermined", "denied"], "any")).toBe("undetermined");
    expect(combineAccess(["denied", "denied"], "any")).toBe("denied");
  });

  it("all: every one must be granted (From before)", () => {
    expect(combineAccess(["granted", "granted"], "all")).toBe("granted");
    expect(combineAccess(["granted", "denied"], "all")).toBe("denied");
    // Still askable: the ask comes before Settings.
    expect(combineAccess(["granted", "undetermined"], "all")).toBe("undetermined");
    expect(combineAccess(["denied", "undetermined"], "all")).toBe("undetermined");
    expect(combineAccess([], "all")).toBe("denied");
  });
});

describe("readers", () => {
  it("map the platform status", async () => {
    native.notifications.getPermissionsAsync.mockResolvedValue({ status: "denied" });
    native.notifications.requestPermissionsAsync.mockResolvedValue({ status: "granted" });
    native.photos.getPermissionsAsync.mockResolvedValue({ status: "granted", accessPrivileges: "limited" });
    expect(await notificationAccess()).toBe("denied");
    expect(await requestNotificationAccess()).toBe("granted");
    expect(await photosAccess()).toBe("granted");
  });

  it("reject when iOS can't be asked, so each caller keeps its own fallback", async () => {
    native.notifications.getPermissionsAsync.mockRejectedValue(new Error("no bridge"));
    await expect(notificationAccess()).rejects.toThrow("no bridge");
  });
});

describe("ensureCameraAccess", () => {
  it("is true when allowed, with no alert", async () => {
    native.camera.requestCameraPermissionsAsync.mockResolvedValue({ status: "granted" });
    expect(await ensureCameraAccess()).toBe(true);
    expect(native.alert).not.toHaveBeenCalled();
  });

  it("explains and offers Settings when not allowed", async () => {
    native.camera.requestCameraPermissionsAsync.mockResolvedValue({ status: "denied" });
    expect(await ensureCameraAccess()).toBe(false);
    const [title, body, buttons] = native.alert.mock.calls[0];
    expect(title).toBe("Allow camera access");
    expect(body).toBe("To take a photo, allow camera access in Settings.");
    buttons[1].onPress();
    expect(native.openSettings).toHaveBeenCalled();
  });
});
