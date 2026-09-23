import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function getErrorMessage(
  err: unknown,
  fallback = "An unexpected error occurred",
): string {
  if (!err) return fallback;
  if (typeof err === "string" && err.trim()) return err;

  const errorObj = err as {
    response?: {
      data?: {
        error?: { message?: string } | string;
        message?: string;
      };
    };
    message?: string;
  };

  const apiError = errorObj.response?.data?.error;
  if (typeof apiError === "string" && apiError.trim()) return apiError;
  if (apiError && typeof apiError === "object" && apiError.message) {
    return apiError.message;
  }
  if (errorObj.response?.data?.message) return errorObj.response.data.message;
  if (errorObj.message) return errorObj.message;

  return fallback;
}
