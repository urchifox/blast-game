import Phaser from "phaser"

import { OnTileClickCallback, LayoutSnapshot } from "../types"
import { TileSnapshot } from "../domain/tile"
import { wait } from "../../helpers/time"
import {
	TILE_APPEAR_DURATION_MS,
	TILE_BOUNCE_HEIGHT_RATIO,
	TILE_BOUNCE_DURATION_MS,
	TILE_REMOVE_DURATION_MS,
	MIN_TILE_FALL_DURATION_MS,
	TILE_FALL_SPEED,
	TILE_SHUFFLE_DURATION_MS,
} from "../flow/animationRules"
import { easeInOutBack } from "../../helpers/animation"
import { GridSnapshot } from "../domain/grid"
import { RendererParams } from "./phaserRenderer"

export const SCENE_KEY = "blast"
const tileTextureModules = import.meta.glob("../assets/img/tile-*.png", {
	eager: true,
	import: "default",
}) as Record<string, string>

export type PhaserSceneProps = {
	getContainerOffset: () => { offsetX: number; offsetY: number }
	getTileImage: (tileSnapshot: TileSnapshot) => string
	getTileSnapshot: (id: string) => TileSnapshot | undefined
}

export class PhaserScene extends Phaser.Scene {
	private readonly getContainerOffset: PhaserSceneProps["getContainerOffset"]
	private readonly getTileImage: PhaserSceneProps["getTileImage"]
	private readonly getTileSnapshot: PhaserSceneProps["getTileSnapshot"]

	private readonly tilesMap = new Map<string, Phaser.GameObjects.Sprite>()
	private readonly scaleTweens = new Map<
		Phaser.GameObjects.Sprite,
		Phaser.Tweens.Tween
	>()
	private readonly positionTweens = new Map<
		Phaser.GameObjects.Sprite,
		Phaser.Tweens.Tween
	>()
	private isReady = false
	private onReadyCallbacks: Array<() => void> = []
	private onTileClick: OnTileClickCallback | null = null

	private offsetX = 0
	private offsetY = 0

	constructor(props: PhaserSceneProps) {
		super(SCENE_KEY)
		this.getContainerOffset = props.getContainerOffset
		this.getTileImage = props.getTileImage
		this.getTileSnapshot = props.getTileSnapshot
	}

	// #region Initialization

	preload() {
		Object.entries(tileTextureModules).forEach(([modulePath, textureUrl]) => {
			const fileName = modulePath.split("/").pop()
			if (fileName === undefined) {
				return
			}

			const key = fileName.replace(/\.[^.]+$/, "")
			this.load.image(key, textureUrl)
		})
	}

	create() {
		this.isReady = true
		this.onReadyCallbacks.forEach((callback) => callback())
		this.onReadyCallbacks = []
	}

	onReady(callback: () => void) {
		if (this.isReady) {
			callback()
			return
		}

		this.onReadyCallbacks.push(callback)
	}

	setOnTileClick(onTileClick: RendererParams<"setOnTileClick">) {
		this.onTileClick = onTileClick
	}

	// #endregion

	// #region Resizing

	resize({
		tilesSnapshots,
		gridSnapshot,
		layoutSnapshot,
	}: RendererParams<"resize">) {
		for (const tileSnapshot of tilesSnapshots) {
			const tileSprite = this.tilesMap.get(tileSnapshot.id)
			if (tileSprite === undefined) {
				continue
			}
			this.updateTile(tileSnapshot, tileSprite, gridSnapshot, layoutSnapshot)
		}
	}

	private updateTile(
		tileSnapshot: TileSnapshot,
		tileSprite: Phaser.GameObjects.Sprite,
		gridSnapshot: GridSnapshot,
		layoutSnapshot: LayoutSnapshot
	) {
		const { x, y, zIndex, tileWidth, tileHeight } =
			this.getTileVisualProperties(tileSnapshot, gridSnapshot, layoutSnapshot)
		tileSprite.setPosition(x, y)
		tileSprite.setDepth(zIndex)
		tileSprite.setDisplaySize(tileWidth, tileHeight)
	}

	// #endregion

	// #region Rendering

	async renderTiles({
		tilesSnapshots,
		gridSnapshot,
		layoutSnapshot,
		isAppearOnDefaultPosition,
	}: RendererParams<"renderTiles">) {
		let pauseDuration = 0
		if (isAppearOnDefaultPosition === true) {
			const tileHeight = layoutSnapshot.tileHeight
			const fallingDuration = this.getFallingDuration({
				distance: tileHeight,
				tileHeight: tileHeight,
			})
			pauseDuration = fallingDuration + TILE_APPEAR_DURATION_MS
		}

		const renderTasks = tilesSnapshots.map(async (tile, index) => {
			await this.renderTile({
				tileSnapshot: tile,
				gridSnapshot,
				layoutSnapshot,
				isAppearOnDefaultPosition,
				pauseDuration: index * pauseDuration,
			})
		})

		await Promise.all(renderTasks)
	}

	private async renderTile({
		tileSnapshot,
		gridSnapshot,
		layoutSnapshot,
		isAppearOnDefaultPosition,
		pauseDuration,
	}: {
		tileSnapshot: TileSnapshot
		gridSnapshot: GridSnapshot
		layoutSnapshot: LayoutSnapshot
		isAppearOnDefaultPosition?: boolean
		pauseDuration?: number
	}) {
		const { x, y, zIndex, tileWidth, tileHeight, imageKey } =
			this.getTileVisualProperties(
				tileSnapshot,
				gridSnapshot,
				layoutSnapshot,
				isAppearOnDefaultPosition
			)

		const tileSprite = this.add
			.sprite(x, y, imageKey)
			.setDepth(zIndex)
			.setDisplaySize(tileWidth, tileHeight)
			.setInteractive({ useHandCursor: true })

		const id = tileSnapshot.id
		this.tilesMap.set(id, tileSprite)
		tileSprite.on("pointerdown", () => this.onTileClick?.(id))

		await this.animateAppear({ tileSprite, layoutSnapshot, pauseDuration })
		if (isAppearOnDefaultPosition === true) {
			const latestTileSnapshot = this.getTileSnapshot(id)
			if (latestTileSnapshot === undefined) {
				return
			}
			await this.animateFallingToCurrentPosition(
				latestTileSnapshot,
				gridSnapshot,
				layoutSnapshot
			)
		}
	}

	private async animateAppear({
		tileSprite,
		layoutSnapshot,
		pauseDuration,
	}: {
		tileSprite: Phaser.GameObjects.Sprite
		layoutSnapshot: LayoutSnapshot
		pauseDuration?: number
	}) {
		tileSprite.disableInteractive()
		const { scaleX, scaleY } = this.getInitialTileScale(
			tileSprite,
			layoutSnapshot
		)
		tileSprite.setScale(0)
		tileSprite.setAlpha(0)

		if (pauseDuration !== undefined && pauseDuration > 0) {
			await wait(pauseDuration)
		}
		return new Promise<void>((resolve) => {
			const onTweenComplete = () => {
				this.scaleTweens.delete(tileSprite)
				tileSprite.setInteractive({ useHandCursor: true })
				resolve()
			}

			const appearingTween = this.tweens.add({
				targets: tileSprite,
				alpha: 1,
				scaleX,
				scaleY,
				duration: TILE_APPEAR_DURATION_MS,
				ease: "Quad.easeOut",
				onComplete: onTweenComplete,
				onStop: onTweenComplete,
			})

			this.scaleTweens.set(tileSprite, appearingTween)
		})
	}

	// #endregion

	// #region Falling

	async fallTilesToCurrentPositions({
		tilesSnapshots,
		gridSnapshot,
		layoutSnapshot,
	}: RendererParams<"fallTilesToCurrentPositions">) {
		const moveTasks = tilesSnapshots.map((tileSnapshot) =>
			this.animateFallingToCurrentPosition(
				tileSnapshot,
				gridSnapshot,
				layoutSnapshot
			)
		)

		await Promise.all(moveTasks)
	}

	private async animateFallingToCurrentPosition(
		tileSnapshot: TileSnapshot,
		gridSnapshot: GridSnapshot,
		layoutSnapshot: LayoutSnapshot
	) {
		const tileSprite = this.tilesMap.get(tileSnapshot.id)
		if (tileSprite === undefined) {
			return
		}

		const { x, y, zIndex, tileHeight } = this.getTileVisualProperties(
			tileSnapshot,
			gridSnapshot,
			layoutSnapshot
		)

		/* Prevent false moving upwards */
		if (tileSprite.y > y) {
			return
		}

		const currentMovingTween = this.positionTweens.get(tileSprite)
		currentMovingTween?.stop()
		this.positionTweens.delete(tileSprite)
		tileSprite.disableInteractive()

		const distance = Phaser.Math.Distance.Between(
			tileSprite.x,
			tileSprite.y,
			x,
			y
		)
		const moveDuration = this.getFallingDuration({ distance, tileHeight })
		const bounceHeight = tileHeight * TILE_BOUNCE_HEIGHT_RATIO

		await new Promise<void>((resolve) => {
			const onTweenComplete = () => {
				tileSprite.setDepth(zIndex)
				this.positionTweens.delete(tileSprite)
				tileSprite.setInteractive({ useHandCursor: true })
				resolve()
			}

			const moveTween = this.tweens.add({
				targets: tileSprite,
				x,
				y,
				duration: moveDuration,
				ease: "Quad.easeIn",
				onComplete: () => {
					onTweenComplete()
					void this.animateBouncing(tileSprite, y - bounceHeight)
				},
				onStop: onTweenComplete,
			})

			this.positionTweens.set(tileSprite, moveTween)
		})
	}

	private async animateBouncing(
		tileSprite: Phaser.GameObjects.Sprite,
		bounceY: number
	) {
		await new Promise<void>((resolve) => {
			const onTweenComplete = () => {
				if (this.positionTweens.get(tileSprite) === bounceTween) {
					this.positionTweens.delete(tileSprite)
				}
				resolve()
			}

			const bounceTween = this.tweens.add({
				targets: tileSprite,
				y: bounceY,
				duration: TILE_BOUNCE_DURATION_MS / 2,
				ease: "Sine.easeOut",
				yoyo: true,
				onComplete: onTweenComplete,
				onStop: onTweenComplete,
			})

			this.positionTweens.set(tileSprite, bounceTween)
		})
	}

	// #endregion

	async swapTiles({
		tilesSnapshots,
		gridSnapshot,
		layoutSnapshot,
	}: RendererParams<"swapTiles">) {
		const shuffleTasks = tilesSnapshots.map((tileSnapshot) =>
			this.animateShuffling(tileSnapshot, gridSnapshot, layoutSnapshot)
		)
		await Promise.all(shuffleTasks)
	}

	// #region Removing

	async removeTile(tileId: RendererParams<"removeTile">) {
		const tileSprite = this.tilesMap.get(tileId)
		if (tileSprite === undefined) {
			return
		}

		tileSprite.disableInteractive()
		this.tilesMap.delete(tileId)
		const appearingTween = this.scaleTweens.get(tileSprite)
		appearingTween?.stop()
		this.scaleTweens.delete(tileSprite)

		await new Promise<void>((resolve) => {
			this.tweens.add({
				targets: tileSprite,
				scale: 0,
				alpha: 0,
				duration: TILE_REMOVE_DURATION_MS,
				ease: "Quad.easeOut",
				onComplete: () => {
					tileSprite.destroy()
					resolve()
				},
			})
		})
	}

	// #endregion

	// #region Shuffling

	async shuffleTiles({
		tilesSnapshots,
		gridSnapshot,
		layoutSnapshot,
	}: RendererParams<"shuffleTiles">) {
		const shuffleTasks = tilesSnapshots.map((tileSnapshot) =>
			this.animateShuffling(tileSnapshot, gridSnapshot, layoutSnapshot)
		)
		await Promise.all(shuffleTasks)
	}

	private async animateShuffling(
		tileSnapshot: TileSnapshot,
		gridSnapshot: GridSnapshot,
		layoutSnapshot: LayoutSnapshot
	) {
		const tileSprite = this.tilesMap.get(tileSnapshot.id)
		if (tileSprite === undefined) {
			return
		}

		const currentMovingTween = this.positionTweens.get(tileSprite)
		currentMovingTween?.stop()
		this.positionTweens.delete(tileSprite)
		tileSprite.disableInteractive()

		tileSprite.setDepth(Infinity)
		const { x, y, zIndex } = this.getTileVisualProperties(
			tileSnapshot,
			gridSnapshot,
			layoutSnapshot
		)

		const { scaleX, scaleY } = this.getInitialTileScale(
			tileSprite,
			layoutSnapshot
		)
		const scale = 1.05

		await new Promise<void>((resolve) => {
			const onTweenComplete = () => {
				this.positionTweens.delete(tileSprite)
				tileSprite.setInteractive({ useHandCursor: true })
				tileSprite.setDepth(zIndex)

				resolve()
			}

			this.tweens.add({
				targets: tileSprite,
				scaleX: scaleX * scale,
				scaleY: scaleY * scale,
				duration: TILE_SHUFFLE_DURATION_MS / 2,
				ease: "Cubic.easeInOut",
				onComplete: onTweenComplete,
				onStop: onTweenComplete,
				yoyo: true,
			})

			const moveTween = this.tweens.add({
				targets: tileSprite,
				x,
				y,
				duration: TILE_SHUFFLE_DURATION_MS,
				ease: easeInOutBack,
				onComplete: onTweenComplete,
				onStop: onTweenComplete,
			})
			this.positionTweens.set(tileSprite, moveTween)
		})
	}

	// #endregion

	async clearTiles() {
		const removeTasks = Array.from(this.tilesMap.entries()).map(
			([id, tileSprite]) =>
				this.removeTile(id).then(() => this.tweens.killTweensOf(tileSprite))
		)
		await Promise.all(removeTasks)
		this.scaleTweens.clear()
		this.positionTweens.clear()
		this.tilesMap.clear()
	}

	// #region Selecting

	async selectTile({
		tileSnapshot,
		layoutSnapshot,
	}: RendererParams<"selectTile">) {
		const tileSprite = this.tilesMap.get(tileSnapshot.id)
		if (tileSprite === undefined) {
			return
		}
		tileSprite.setDepth(Infinity)
		const { scaleX, scaleY } = this.getInitialTileScale(
			tileSprite,
			layoutSnapshot
		)

		const scale = 1.1
		tileSprite.disableInteractive()

		await new Promise<void>((resolve) => {
			this.tweens.add({
				targets: tileSprite,
				scaleX: scaleX * scale,
				scaleY: scaleY * scale,
				duration: 300,
				ease: "Cubic.easeInOut",
				onComplete: () => resolve(),
				onStop: () => resolve(),
			})
		})
	}

	async unselectTile({
		tileSnapshot,
		gridSnapshot,
		layoutSnapshot,
	}: RendererParams<"unselectTile">) {
		const tileSprite = this.tilesMap.get(tileSnapshot.id)
		if (tileSprite === undefined) {
			return
		}

		const { scaleX, scaleY } = this.getInitialTileScale(
			tileSprite,
			layoutSnapshot
		)

		await new Promise<void>((resolve) => {
			const onEnd = () => {
				const { zIndex } = this.getTileVisualProperties(
					tileSnapshot,
					gridSnapshot,
					layoutSnapshot
				)
				tileSprite.setDepth(zIndex)
				tileSprite.setInteractive({ useHandCursor: true })
				resolve()
			}
			this.tweens.add({
				targets: tileSprite,
				scaleX,
				scaleY,
				duration: 300,
				ease: "Cubic.easeInOut",
				onComplete: onEnd,
				onStop: onEnd,
			})
		})
	}

	// #endregion

	// #region Helpers

	setOffsets() {
		const { offsetX, offsetY } = this.getContainerOffset()
		this.offsetX = offsetX
		this.offsetY = offsetY
	}

	private getTileVisualProperties(
		tileSnapshot: TileSnapshot,
		gridSnapshot: GridSnapshot,
		layoutSnapshot: LayoutSnapshot,
		isAppearOnDefaultPosition?: boolean
	) {
		const { column, row } = tileSnapshot
		const { rows } = gridSnapshot
		const { tileWidth, tileHeight, tileGapX, tileGapY } = layoutSnapshot
		const x = column * (tileWidth + tileGapX) + tileWidth / 2 + this.offsetX
		const y =
			isAppearOnDefaultPosition === true
				? this.offsetY + tileHeight / 2
				: row * (tileHeight + tileGapY) + tileHeight / 2 + this.offsetY
		const zIndex = rows - row
		const imageKey = this.getTileImage(tileSnapshot)

		return { x, y, zIndex, tileWidth, tileHeight, imageKey }
	}

	private getFallingDuration({
		distance,
		tileHeight,
	}: {
		distance: number
		tileHeight: number
	}) {
		return Math.max(
			MIN_TILE_FALL_DURATION_MS,
			(distance / (Math.max(tileHeight, 1) * TILE_FALL_SPEED)) * 1000
		)
	}

	getInitialTileScale(
		tileSprite: Phaser.GameObjects.Sprite,
		layoutSnapshot: LayoutSnapshot
	) {
		const { tileWidth, tileHeight } = layoutSnapshot
		const frameWidth = tileSprite.frame.width
		const frameHeight = tileSprite.frame.height
		const scaleX = tileWidth / frameWidth
		const scaleY = tileHeight / frameHeight
		return { scaleX, scaleY }
	}

	// #endregion
}
