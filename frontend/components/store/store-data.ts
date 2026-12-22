import { createContext, useContext } from "react";
import useSWR, { useSWRConfig } from "swr";
import useSWRImmutable from "swr/immutable";
import { api, type ApiError, type Schema } from "@/lib/api/client";
import { load } from "@/lib/picture";
import { tokenStore } from "@/lib/session";
import { awaitsAnswer, stateOf } from "@/lib/store";
import { pause } from "@/lib/utils";

type Order = Schema<"Order">;
type OrderDetail = Schema<"OrderDetail">;
type Message = Schema<"Message">;

/** Where this device keeps the key of its demo store. */
export const storeKey = tokenStore("workspace");

/** Empty until the browser has looked whether there is a key. Nothing is read before that. */
export const StoreToken = createContext("");
export const useStoreToken = () => useContext(StoreToken);

export function useOrders() {
  const token = useStoreToken();
  const { data, error, mutate } = useSWR<Schema<"OrderList">, ApiError>(token ? "orders" : null, () =>
    api.orders(token),
  );
  return { orders: data?.orders, error, reload: async () => void (await mutate()) };
}

/** What the messages changed so far, counted again whenever one of the orders is not what it was. */
export function useSummary(orders: Order[] | undefined) {
  const token = useStoreToken();
  const key = token && orders ? ["summary", orders.map(stateOf).join()] : null;
  return useSWR<Schema<"Summary">, ApiError>(key, () => api.summary(token), { keepPreviousData: true }).data;
}

/** How this store holds its orders. */
export function useSettings() {
  const token = useStoreToken();
  return useSWR<Schema<"Settings">, ApiError>(token ? "settings" : null, () => api.settings(token));
}

/** What the shop sells. The garments come with their pictures, unless those take longer than a moment. */
export const useCatalog = () =>
  useSWRImmutable<Schema<"Catalog">, ApiError>("catalog", async () => {
    const catalog = await api.catalog();
    const pictures = catalog.products.flatMap(({ variants }) => variants.slice(0, 1).map(({ garment }) => load(garment.url)));
    await Promise.race([Promise.allSettled(pictures), pause(1500)]);
    return catalog;
  });

/** An order with its log, read again every five seconds while somebody may answer it. */
export function useOrder(id: string) {
  const token = useStoreToken();
  const { data, error, mutate } = useSWR<OrderDetail, ApiError>(
    token ? ["order", id] : null,
    () => api.order(token, id),
    { refreshInterval: (order) => (order && awaitsAnswer(order) ? 5000 : 0) },
  );

  /** Shown no earlier than asked, so that a cause is seen before its effect. */
  async function reload(atLeastMs = 0) {
    const read = () => Promise.all([api.order(token, id), pause(atLeastMs)]).then(([order]) => order);
    // A read that fails is made up for by the next one, and `error` tells about those.
    await mutate(read, { revalidate: false, throwOnError: false });
  }

  return {
    order: data,
    error,
    reload,
    replace: (order: OrderDetail) => void mutate(order, { revalidate: false }),
  };
}

/** The text for the shopper. Only a held order has one; what was read before it was settled stays on screen. */
export function useMessage({ id, status, message_sent_at }: Pick<Order, "id" | "status" | "message_sent_at">) {
  const token = useStoreToken();
  const { mutate } = useSWRConfig();
  const { data, error } = useSWRImmutable<Message, ApiError>(
    message_sent_at ? ["message", id] : null,
    status === "on_hold" ? () => api.prepareMessage(token, id) : null,
  );
  return {
    message: data,
    error,
    keep: (message: Message) => void mutate(["message", id], message, { revalidate: false }),
  };
}
