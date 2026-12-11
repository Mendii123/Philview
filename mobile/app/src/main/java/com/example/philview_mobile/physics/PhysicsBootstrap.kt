package com.example.philview_mobile.physics

import com.github.stephengold.joltjni.Jolt
import com.github.stephengold.joltjni.JoltPhysicsObject

object PhysicsBootstrap {
    @Volatile
    private var initialized = false

    @Synchronized
    fun ensureInitialized() {
        if (initialized) return

        System.loadLibrary("joltjni")
        JoltPhysicsObject.startCleaner()
        check(Jolt.newFactory()) { "Unable to initialize the Jolt factory." }
        Jolt.registerTypes()
        initialized = true
    }
}
