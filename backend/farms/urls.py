from rest_framework.routers import DefaultRouter

from farms.views import FarmViewSet, PlotViewSet

router = DefaultRouter()
router.register("farms", FarmViewSet, basename="farm")
router.register("plots", PlotViewSet, basename="plot")

urlpatterns = router.urls
