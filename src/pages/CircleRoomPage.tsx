import { useState, type FormEvent, type KeyboardEvent } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Ban,
  CheckCircle2,
  Lock,
  MessageSquare,
  Plus,
  Send,
  Sparkles,
  Timer,
  Users,
} from "lucide-react";
import { formatRupees } from "@shared/brand";
import { CATALOG_ITEMS } from "@shared/catalog";
import { AppShell } from "@/components/app/AppShell";
import {
  CircleWorkspaceHeader,
  useCircleRoom,
} from "@/components/product/CircleWorkspaceHeader";
import { FairPickupDiagram } from "@/components/product/FairPickupDiagram";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CountdownTimer } from "@/components/ui/CountdownTimer";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastRegion";

export default function CircleRoomPage() {
  const { id = "" } = useParams<{ id: string }>();
  const { circle, activeUserId, loading, error, refresh } = useCircleRoom(id);
  const { notify } = useToast();

  const [search, setSearch] = useState("");
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [customName, setCustomName] = useState("");
  const [customPackSize, setCustomPackSize] = useState("");
  const [customQty, setCustomQty] = useState(1);
  const [customPriceRupees, setCustomPriceRupees] = useState("");
  const [customUrl, setCustomUrl] = useState("");
  const [addingCustom, setAddingCustom] = useState(false);
  const [chatText, setChatText] = useState("");
  const [sendingChat, setSendingChat] = useState(false);

  const handleAddCustomItem = async (e: FormEvent) => {
    e.preventDefault();
    const priceNum = Number(customPriceRupees);
    if (!customName.trim() || !customPackSize.trim() || !Number.isFinite(priceNum) || priceNum < 1) {
      notify("Enter item name, pack size, and a valid price in Rs.", "error");
      return;
    }
    setAddingCustom(true);
    try {
      const key = typeof crypto !== "undefined" ? crypto.randomUUID() : `${Date.now()}`;
      const res = await fetch(`/api/circles/${id}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: customName.trim(),
          packSize: customPackSize.trim(),
          qty: customQty,
          unitPricePaise: Math.round(priceNum * 100),
          productUrl: customUrl.trim() || undefined,
          idempotencyKey: `custom_${id}_${key}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Could not add custom item", "error");
        return;
      }
      notify("Aapka share lock ho gaya — custom item added!", "success");
      setCustomName("");
      setCustomPackSize("");
      setCustomQty(1);
      setCustomPriceRupees("");
      setCustomUrl("");
      await refresh();
    } finally {
      setAddingCustom(false);
    }
  };

  const handleAddItem = async (catalogItemId: string, qty = 1) => {
    setBusyItemId(catalogItemId);
    try {
      const key = typeof crypto !== "undefined" ? crypto.randomUUID() : `${Date.now()}`;
      const res = await fetch(`/api/circles/${id}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          catalogItemId,
          qty,
          idempotencyKey: `add_${id}_${catalogItemId}_${key}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Could not add item", "error");
        return;
      }
      notify("Aapka share lock ho gaya — item added to circle basket!", "success");
      await refresh();
    } finally {
      setBusyItemId(null);
    }
  };

  const handleAddGapFiller = async () => {
    if (!circle?.gapFiller) return;
    for (const pick of circle.gapFiller.items) {
      await handleAddItem(pick.item.id, pick.qty);
    }
  };

  const handleClaimTakeover = async (offerId: string) => {
    const key = typeof crypto !== "undefined" ? crypto.randomUUID() : `${offerId}_${activeUserId}`;
    const res = await fetch(`/api/circles/${id}/takeover`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        offerId,
        idempotencyKey: `claim_${offerId}_${key}`,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify(data.error ?? "Could not claim item", "error");
      return;
    }
    notify("Claimed! You grabbed the dropped item and helped split the penalty.", "success");
    await refresh();
  };

  const sendMessage = async () => {
    if (!chatText.trim() || sendingChat) return;
    setSendingChat(true);
    try {
      const res = await fetch(`/api/circles/${id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: chatText }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Message could not be sent", "error");
        return;
      }
      setChatText("");
      await refresh();
    } finally {
      setSendingChat(false);
    }
  };

  const handleChatSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage();
  };

  const handleChatKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void sendMessage();
    }
  };

  const filteredCatalog = CATALOG_ITEMS.filter((item) =>
    item.name.toLowerCase().includes(search.toLowerCase())
  );

  const openTakeovers = circle?.takeovers.filter((t) => t.status === "open") ?? [];

  return (
    <AppShell onUserChanged={refresh}>
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : error || !circle ? (
        <Card className="p-6 text-center space-y-3">
          <p className="font-semibold text-[var(--cc-danger)]">{error ?? "Circle unavailable."}</p>
          <Link to="/app" className="underline text-sm font-medium text-[var(--cc-green)]">
            Return to Discover
          </Link>
        </Card>
      ) : (
        <div className="space-y-6">
          <CircleWorkspaceHeader circle={circle} />

          {openTakeovers.length > 0 ? (
            <Card surface="warm" className="p-4 border-2 border-[var(--cc-amber)] space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--cc-amber-ink)]">
                <Icon icon={Timer} size={18} />
                <span>Up for grabs — Claim within 5 minutes!</span>
              </div>
              <ul className="space-y-2">
                {openTakeovers.map((offer) => (
                  <li
                    key={offer.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--cc-radius-md)] bg-[var(--cc-surface)] p-3 border border-[var(--cc-border)]"
                  >
                    <div className="text-sm">
                      <p className="font-semibold text-[var(--cc-ink)]">
                        {offer.qty}x {offer.itemName} ({offer.packSize}) —{" "}
                        <span className="tabular-nums">{formatRupees(offer.realCostPaise)}</span>
                      </p>
                      <p className="text-xs text-[var(--cc-ink-muted)]">
                        Dropped by {offer.originalFirstName} · First neighbour to claim gets it; penalty splits to contributors.
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <CountdownTimer targetIso={offer.expiresAt} />
                      <Button
                        variant="amber"
                        size="sm"
                        disabled={offer.originalMemberId === activeUserId}
                        onClick={() => handleClaimTakeover(offer.id)}
                      >
                        {offer.originalMemberId === activeUserId
                          ? "Your dropped item"
                          : `Claim ${formatRupees(offer.realCostPaise)}`}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <div className="grid gap-6 lg:grid-cols-12 items-start">
            <div className="lg:col-span-7 space-y-6">
              {circle.gapFiller && (circle.status === "OPEN" || circle.status === "READY_CHECK") ? (
                <Card surface="mint" className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--cc-green)]">
                      <Icon icon={Sparkles} size={14} />
                      Smart Gap Filler (Cheapest staple bundle)
                    </p>
                    <p className="text-sm font-medium text-[var(--cc-ink)]">
                      Add{" "}
                      {circle.gapFiller.items
                        .map((p) => `${p.qty}x ${p.item.name}`)
                        .join(" + ")}{" "}
                      (<span className="tabular-nums">{formatRupees(circle.gapFiller.totalPaise)}</span>) to unlock Rs 0 delivery.
                    </p>
                  </div>
                  <Button variant="amber" size="sm" onClick={handleAddGapFiller}>
                    <Icon icon={Plus} size={15} />
                    Add &amp; unlock free delivery
                  </Button>
                </Card>
              ) : null}

              <Card className="p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xl font-semibold text-[var(--cc-ink)]">
                    Live Pooled Basket
                  </h2>
                  <span className="text-xs text-[var(--cc-ink-muted)] tabular-nums">
                    {circle.items.filter((i) => i.status === "active" || i.status === "claimed").length} active lines
                  </span>
                </div>

                {circle.items.length === 0 ? (
                  <p className="text-sm text-[var(--cc-ink-muted)] py-4">
                    No items in this basket yet. Pick an item below to lock your wallet share.
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--cc-border)]">
                    {circle.items.map((item) => (
                      <li key={item.id} className="py-3 flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-[var(--cc-ink)]">
                            {item.qty}x {item.name}{" "}
                            <span className="font-normal text-xs text-[var(--cc-ink-muted)]">
                              ({item.packSize})
                            </span>
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--cc-ink-muted)]">
                            <span className="inline-flex items-center gap-1">
                              <Icon icon={Lock} size={11} className="text-[var(--cc-green)]" />
                              {item.memberFirstName}
                            </span>
                            {item.productUrl ? (
                              <a
                                href={item.productUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="underline text-[var(--cc-green)] hover:text-[var(--cc-green-hover)]"
                              >
                                Product link
                              </a>
                            ) : null}
                            {item.status !== "active" ? (
                              <Badge
                                tone={
                                  item.status === "up_for_grabs"
                                    ? "amber"
                                    : item.status === "claimed"
                                      ? "mint"
                                      : "neutral"
                                }
                              >
                                {item.status.replaceAll("_", " ")}
                              </Badge>
                            ) : null}
                          </div>
                        </div>
                        <span className="text-sm font-semibold text-[var(--cc-ink)] tabular-nums">
                          {formatRupees(item.totalPaise)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              {circle.status === "OPEN" || circle.status === "READY_CHECK" ? (
                <Card className="p-5 space-y-5">
                  <form onSubmit={handleAddCustomItem} className="space-y-3 pb-4 border-b border-[var(--cc-border)]">
                    <div>
                      <h2 className="text-xl font-semibold text-[var(--cc-ink)]">
                        Add any item
                      </h2>
                      <p className="text-xs text-[var(--cc-ink-muted)]">
                        Name, pack size, quantity, price, and optional product link. Wallet locks immediately.
                      </p>
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={80}
                        placeholder="Item name (e.g. Amul Gold Milk)"
                        aria-label="Item name"
                        value={customName}
                        onChange={(e) => setCustomName(e.target.value)}
                        className="w-full min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3 text-sm"
                      />
                      <input
                        type="text"
                        required
                        maxLength={40}
                        placeholder="Pack size (e.g. 500 ml)"
                        aria-label="Pack size"
                        value={customPackSize}
                        onChange={(e) => setCustomPackSize(e.target.value)}
                        className="w-full min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3 text-sm"
                      />
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-12">
                      <input
                        type="number"
                        min={1}
                        max={10}
                        required
                        aria-label="Quantity"
                        value={customQty}
                        onChange={(e) => setCustomQty(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                        className="sm:col-span-3 w-full min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3 text-sm tabular-nums"
                      />
                      <input
                        type="number"
                        min={1}
                        max={5000}
                        step="0.5"
                        required
                        placeholder="Price (Rs)"
                        aria-label="Unit price in rupees"
                        value={customPriceRupees}
                        onChange={(e) => setCustomPriceRupees(e.target.value)}
                        className="sm:col-span-4 w-full min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3 text-sm tabular-nums"
                      />
                      <input
                        type="url"
                        placeholder="Product link (optional)"
                        aria-label="Optional product link"
                        value={customUrl}
                        onChange={(e) => setCustomUrl(e.target.value)}
                        className="sm:col-span-5 w-full min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3 text-sm"
                      />
                    </div>
                    <Button type="submit" variant="primary" size="sm" disabled={addingCustom}>
                      <Icon icon={Plus} size={15} />
                      <span>{addingCustom ? "Adding..." : "Add custom item"}</span>
                    </Button>
                  </form>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold text-[var(--cc-ink)]">
                        Or quick-pick from {circle.platformLabel} catalog
                      </h3>
                      <p className="text-xs text-[var(--cc-ink-muted)]">
                        Need funds?{" "}
                        <Link to="/app/wallet" className="underline font-medium text-[var(--cc-green)]">
                          Top up wallet
                        </Link>
                      </p>
                    </div>
                  </div>

                  <search>
                    <label htmlFor="catalog-search" className="visually-hidden">
                      Search items
                    </label>
                    <input
                      id="catalog-search"
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search Maggi, Amul milk, dahi, bread..."
                      className="w-full min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3.5 text-sm"
                    />
                  </search>

                  <ul className="divide-y divide-[var(--cc-border)] max-h-96 overflow-y-auto pr-1">
                    {filteredCatalog.map((item) => (
                      <li key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[var(--cc-ink)] truncate">
                            {item.name}
                          </p>
                          <p className="text-xs text-[var(--cc-ink-muted)] tabular-nums">
                            {item.packSize} · {formatRupees(item.pricePaise)}
                          </p>
                          {item.restricted ? (
                            <p className="mt-0.5 text-xs text-[var(--cc-danger)] inline-flex items-center gap-1">
                              <Icon icon={Ban} size={12} />
                              {item.restrictionReason}
                            </p>
                          ) : null}
                        </div>
                        {item.restricted ? (
                          <Badge tone="danger">Blocked</Badge>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={busyItemId === item.id}
                            onClick={() => handleAddItem(item.id, 1)}
                          >
                            <Icon icon={Plus} size={14} />
                            <span>{busyItemId === item.id ? "Locking..." : "Add & Lock"}</span>
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </Card>
              ) : null}
            </div>

            <div className="lg:col-span-5 space-y-6">
              <Card className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-[var(--cc-ink)] inline-flex items-center gap-2">
                    <Icon icon={Users} size={18} className="text-[var(--cc-green)]" />
                    Neighbours ({circle.members.length})
                  </h2>
                  <span className="text-xs text-[var(--cc-ink-muted)] tabular-nums">
                    Arrived: {circle.readyCheck.checkedInCount}/{circle.readyCheck.totalMembers}
                  </span>
                </div>

                <ul className="space-y-2.5">
                  {circle.members.map((m) => (
                    <li
                      key={m.userId}
                      className="rounded-[var(--cc-radius-md)] border border-[var(--cc-border)] bg-[var(--cc-bg)] p-3 flex items-center justify-between gap-2"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-sm text-[var(--cc-ink)]">
                            {m.firstName}
                          </span>
                          {m.role === "host" ? <Badge tone="green">Host</Badge> : null}
                          {m.checkedInAt ? (
                            <Badge tone="mint">
                              <Icon icon={CheckCircle2} size={11} />
                              At spot ({m.checkInMethod})
                            </Badge>
                          ) : null}
                          {m.confirmedHandoverAt ? <Badge tone="mint">Handover OK</Badge> : null}
                        </div>
                        <p className="text-xs text-[var(--cc-ink-muted)] tabular-nums">
                          Trust {m.trustScore} · Basket {formatRupees(m.subtotalPaise)} · Fee{" "}
                          {formatRupees(m.feeSharePaise)}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-semibold text-[var(--cc-success)] tabular-nums">
                          Saved {formatRupees(m.savedPaise)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>

              {circle.pickupAnalysis ? (
                <FairPickupDiagram
                  landmarkName={circle.pickupLandmark}
                  members={circle.pickupAnalysis.memberDistances.slice(0, 4).map((d, idx) => {
                    const positions = [
                      { x: 96, y: 78 },
                      { x: 318, y: 92 },
                      { x: 144, y: 238 },
                      { x: 300, y: 224 },
                    ];
                    const pos = positions[idx % positions.length];
                    return {
                      firstName: d.firstName,
                      x: pos.x,
                      y: pos.y,
                      distanceMeters: d.distanceMeters,
                    };
                  })}
                />
              ) : (
                <Card className="p-4 text-sm text-[var(--cc-ink-muted)]">
                  Add an item to join this circle and unlock the exact fair pickup landmark and member walking distances.
                </Card>
              )}

              <Card className="p-5 space-y-3">
                <h2 className="text-lg font-semibold text-[var(--cc-ink)] inline-flex items-center gap-2">
                  <Icon icon={MessageSquare} size={18} className="text-[var(--cc-green)]" />
                  Circle Chat
                </h2>
                {!circle.viewerIsMember ? (
                  <p className="text-xs text-[var(--cc-ink-muted)]">
                    Join this circle by adding an item to coordinate pickup with neighbours.
                  </p>
                ) : (
                  <>
                    <ul className="space-y-2 max-h-48 overflow-y-auto pr-1">
                      {circle.messages.length === 0 ? (
                        <li className="text-xs text-[var(--cc-ink-muted)]">
                          No messages yet. Say hi to your neighbours!
                        </li>
                      ) : (
                        circle.messages.map((msg) => (
                          <li key={msg.id} className="text-sm rounded-[var(--cc-radius-md)] bg-[var(--cc-bg)] px-3 py-2">
                            <span className="font-semibold text-[var(--cc-green)]">{msg.firstName}: </span>
                            <span className="text-[var(--cc-ink)]">{msg.body}</span>
                          </li>
                        ))
                      )}
                    </ul>
                    <form onSubmit={handleChatSubmit} className="flex gap-2 pt-1">
                      <label htmlFor="circle-chat-input" className="visually-hidden">
                        Message neighbours
                      </label>
                      <input
                        id="circle-chat-input"
                        type="text"
                        maxLength={280}
                        value={chatText}
                        onKeyDown={handleChatKeyDown}
                        onChange={(e) => setChatText(e.target.value)}
                        placeholder="Gate par aa raha hoon..."
                        className="flex-1 min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3 text-sm"
                      />
                      <Button type="submit" size="sm" disabled={sendingChat || !chatText.trim()}>
                        <Icon icon={Send} size={15} />
                        <span className="visually-hidden">Send</span>
                      </Button>
                    </form>
                  </>
                )}
              </Card>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
