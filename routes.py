from .routes_core import register_core_routes, require_local_token
from .routes_favorites import register_favorite_routes


def register(server):
    register_core_routes(server, require_local_token=require_local_token)
    register_favorite_routes(server, require_local_token=require_local_token)
