from accounts.views import UserListView, UserRoleView
from diagnoses.views import HealthView
from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/health", HealthView.as_view(), name="health"),
    path("api/v1/auth/", include("accounts.urls")),
    path("api/v1/users", UserListView.as_view(), name="users"),
    path("api/v1/users/<int:pk>/role", UserRoleView.as_view(), name="user-role"),
    path("api/v1/", include("catalog.urls")),
    path("api/v1/", include("farms.urls")),
    path("api/v1/", include("diagnoses.urls")),
]
