import { useState } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Building2, Check, ChevronDown, Loader2 } from "lucide-react";
import { useAuthStore, type TenantMembershipInfo } from "@/features/auth";

export function TenantSwitcher() {
  const { currentTenantId, memberships, switchTenant } = useAuthStore();
  const [isSwitching, setIsSwitching] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  // Determine current active organization
  const currentMembership =
    memberships.find((m) => m.tenantId === currentTenantId) || memberships[0];

  const currentName = currentMembership?.tenantName || "Select Organization";

  const handleSwitch = async (tenantId: string) => {
    if (tenantId === currentTenantId || isSwitching) return;
    try {
      setIsSwitching(tenantId);
      await switchTenant(tenantId);
    } catch (error) {
      console.error("Failed to switch tenant organization:", error);
    } finally {
      setIsSwitching(null);
      setIsOpen(false);
    }
  };

  return (
    <DropdownMenu.Root open={isOpen} onOpenChange={setIsOpen}>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label="Switch tenant"
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#222222] bg-[#111111]/80 hover:bg-[#1A1A1A] hover:border-[#333333] text-sm text-[#E2E8F0] transition-all focus:outline-none focus:ring-1 focus:ring-[#A68B5B]/50"
        >
          <Building2 className="h-4 w-4 text-[#A68B5B] shrink-0" />
          <span className="max-w-[130px] sm:max-w-[170px] truncate font-medium">
            {currentName}
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 text-[#718096] transition-transform duration-200 shrink-0 ${
              isOpen ? "rotate-180" : ""
            }`}
          />
        </button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={6}
          className="w-64 bg-[#111111] border border-[#2A2A2A] rounded-lg shadow-2xl p-1.5 z-50 animate-in fade-in-80 slide-in-from-top-1"
        >
          <div className="px-2.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-[#718096] flex items-center justify-between">
            <span>Organizations</span>
            <span className="text-[10px] bg-white/[0.06] text-[#A0AEC0] px-1.5 py-0.5 rounded">
              {memberships.length || 1}
            </span>
          </div>

          <div className="space-y-0.5 mt-1">
            {memberships.length > 0 ? (
              memberships.map((membership: TenantMembershipInfo) => {
                const isActive = membership.tenantId === currentTenantId;
                const isLoadingThis = isSwitching === membership.tenantId;

                return (
                  <DropdownMenu.Item
                    key={membership.tenantId}
                    onSelect={(e) => {
                      if (isActive) {
                        e.preventDefault();
                        return;
                      }
                      handleSwitch(membership.tenantId);
                    }}
                    onClick={() => {
                      if (!isActive) {
                        handleSwitch(membership.tenantId);
                      }
                    }}
                    disabled={isActive || !!isSwitching}
                    className={`flex items-center justify-between px-2.5 py-2 rounded-md text-sm cursor-pointer outline-none transition-colors ${
                      isActive
                        ? "bg-[#A68B5B]/15 text-[#A68B5B] font-medium cursor-default"
                        : "text-[#E2E8F0] hover:bg-white/[0.05] hover:text-white focus:bg-white/[0.05] focus:text-white"
                    } ${isSwitching ? "opacity-60 cursor-not-allowed" : ""}`}
                  >
                    <div className="flex flex-col min-w-0 pr-2">
                      <span className="truncate text-sm font-medium">
                        {membership.tenantName}
                      </span>
                      {membership.role && (
                        <span className="text-[11px] text-[#718096] capitalize">
                          {membership.role}
                        </span>
                      )}
                    </div>

                    <div className="shrink-0 flex items-center ml-2">
                      {isLoadingThis ? (
                        <Loader2 className="h-4 w-4 animate-spin text-[#A68B5B]" />
                      ) : isActive ? (
                        <Check className="h-4 w-4 text-[#A68B5B]" />
                      ) : null}
                    </div>
                  </DropdownMenu.Item>
                );
              })
            ) : (
              <div className="px-2.5 py-2 text-xs text-[#718096]">
                {currentName}
              </div>
            )}
          </div>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
