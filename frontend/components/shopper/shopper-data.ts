import useSWR from "swr";
import { api, type ApiError, type Schema } from "@/lib/api/client";

type ShopperOrder = Schema<"ShopperOrder">;

/** `cacheKey` stands for the order. The token itself must never end up in a key. */
export function useShopperOrder(token: string, cacheKey: string) {
  const { data, error, mutate } = useSWR<ShopperOrder, ApiError>(["shopper", cacheKey], () => api.shopperOrder(token));
  return {
    order: data,
    error,
    reload: async () => void (await mutate()),
    replace: async (order: ShopperOrder) => void (await mutate(order, { revalidate: false })),
  };
}
