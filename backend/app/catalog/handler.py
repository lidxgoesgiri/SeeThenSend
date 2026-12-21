from fastapi import APIRouter, Response

from app.catalog import service
from app.catalog.model import Catalog, Product, Variant
from app.platform.apperr import not_found

router = APIRouter()


@router.get("/catalog")
def catalog() -> Catalog:
    stock = service.load()
    products: dict[str, Product] = {}
    for i in stock.items.values():
        product = products.setdefault(
            i.product_id, Product(id=i.product_id, title=i.title, price_inr=i.price_inr, variants=[])
        )
        product.variants.append(
            Variant(
                id=i.id,
                color_name=i.color_name,
                color_hex=i.color_hex,
                in_stock=i.in_stock,
                garment=i.garment.image,
                on_model=i.on_model,
                on_sample=i.on_sample,
            )
        )
    return Catalog(store_name=stock.store_name, products=list(products.values()))


@router.get("/catalog/images/{file}")
def picture(file: str) -> Response:
    found = service.load().files.get(file)
    if found is None:
        raise not_found()
    headers = {"Cache-Control": "public, max-age=31536000, immutable"}  # the link carries a hash of the content
    return Response(found.data, media_type=found.mime, headers=headers)
