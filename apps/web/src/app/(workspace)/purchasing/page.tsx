import { requireActor, serverApi } from '@/lib/session';
import { Purchasing, type Order } from '@/components/purchasing';
export default async function PurchasingPage() {
  const [actor, orders, vendors, products, locations] = await Promise.all([
    requireActor(),
    serverApi<Order[]>('purchase-orders'),
    serverApi<any>('masters/vendors'),
    serverApi<any>('masters/products'),
    serverApi<any>('masters/locations'),
  ]);
  return (
    <Purchasing
      actor={actor}
      orders={orders}
      vendors={vendors.items}
      products={products.items}
      locations={locations.items}
    />
  );
}
