// @vitest-environment happy-dom

import { queryElement, queryElements } from "../helpers/dom"
import { ErrorUI } from "./errorUI"
import {
	createMountGate,
	FAKE_VIEW_NAME,
	FakeView,
	FailingFakeView,
	FAILING_FAKE_VIEW_NAME,
	installFakeViewTemplates,
	SLOW_FAKE_VIEW_NAME,
	SlowFakeView,
} from "./fakeViews"
import { LoadingScreen } from "./loadingScreen"
import { ViewManager } from "./viewManager"

function createSUT() {
	const loadingScreenRoot = document.createElement("div")
	document.body.appendChild(loadingScreenRoot)
	const appRoot = document.createElement("div")
	const loadingScreen = new LoadingScreen({ root: loadingScreenRoot })
	loadingScreen.hide()
	const errorUI = new ErrorUI({ root: appRoot })
	const viewManager = new ViewManager({
		appRoot,
		loadingScreen,
		errorUI,
	})

	return { viewManager, appRoot, loadingScreenRoot, errorUI }
}

function isLoadingScreenHidden(loadingScreenRoot: HTMLElement) {
	return loadingScreenRoot.classList.contains("loading-screen--hidden")
}

describe("ViewManager", () => {
	beforeEach(() => {
		installFakeViewTemplates()
	})

	afterEach(() => {
		document.body.replaceChildren()
	})

	it("mounts the view and hides the loading screen", async () => {
		const { viewManager, appRoot, loadingScreenRoot } = createSUT()

		await viewManager.init({ viewClass: FakeView, viewProps: {} })

		expect(appRoot.querySelector(`#${FAKE_VIEW_NAME}-root`)).not.toBeNull()
		expect(isLoadingScreenHidden(loadingScreenRoot)).toBe(true)
	})

	it("shows the loading screen until the view finishes mounting", async () => {
		const { viewManager, appRoot, loadingScreenRoot } = createSUT()
		const mountGate = createMountGate()

		const opening = viewManager.init({
			viewClass: SlowFakeView,
			viewProps: { mountGate },
		})
		await mountGate.started

		expect(isLoadingScreenHidden(loadingScreenRoot)).toBe(false)

		mountGate.finish()
		await opening

		expect(appRoot.querySelector(`#${SLOW_FAKE_VIEW_NAME}-root`)).not.toBeNull()
		expect(isLoadingScreenHidden(loadingScreenRoot)).toBe(true)
	})

	it("removes the previous view when another view opens", async () => {
		const { viewManager, appRoot } = createSUT()

		await viewManager.init({ viewClass: FakeView, viewProps: {} })
		const firstView = queryElement(`#${FAKE_VIEW_NAME}-root`, appRoot)

		await viewManager.openView({ viewClass: FakeView, viewProps: {} })

		expect(appRoot.contains(firstView)).toBe(false)
		expect(queryElements(`#${FAKE_VIEW_NAME}-root`, appRoot)).toHaveLength(1)
	})

	it("shows ErrorUI and cleans up when mount fails", async () => {
		const { viewManager, appRoot, loadingScreenRoot, errorUI } = createSUT()
		const showSpy = vi.spyOn(errorUI, "show")

		await viewManager.init({ viewClass: FakeView, viewProps: {} })
		await viewManager.openView({ viewClass: FailingFakeView, viewProps: {} })

		expect(showSpy).toHaveBeenCalledExactlyOnceWith(expect.any(Error))
		expect(isLoadingScreenHidden(loadingScreenRoot)).toBe(true)
		expect(appRoot.querySelector(`#${FAILING_FAKE_VIEW_NAME}-root`)).toBeNull()
		expect(appRoot.querySelector(".app-error")).not.toBeNull()
	})
})
