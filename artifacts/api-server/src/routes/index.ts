import { Router, type IRouter } from "express";
import healthRouter from "./health";
import artworksRouter from "./artworks";

const router: IRouter = Router();

router.use(healthRouter);
router.use(artworksRouter);

export default router;
