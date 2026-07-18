import { Router, type IRouter } from "express";
import healthRouter from "./health";
import artworksRouter from "./artworks";
import swarmRouter from "./swarm";

const router: IRouter = Router();

router.use(healthRouter);
router.use(artworksRouter);
router.use(swarmRouter);

export default router;
