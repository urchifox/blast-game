// @vitest-environment happy-dom

import { ErrorUI } from "./errorUI"

describe("ErrorUI", () => {
	it("replaces the root content with an alert message", () => {
		const root = document.createElement("div")
		root.appendChild(document.createElement("span"))
		const errorUI = new ErrorUI({
			root,
			message: "Test error",
		})
		const consoleErrorSpy = vi
			.spyOn(console, "error")
			.mockImplementation(() => {})
		const error = new Error("boom")

		errorUI.show(error)

		const message = root.querySelector(".app-error")
		expect(consoleErrorSpy).toHaveBeenCalledExactlyOnceWith(error)
		expect(root.children).toHaveLength(1)
		expect(message).not.toBeNull()
		expect(message?.getAttribute("role")).toBe("alert")
		expect(message?.textContent).toBe("Test error")
	})
})
