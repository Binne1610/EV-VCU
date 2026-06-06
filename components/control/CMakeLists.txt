idf_component_register(SRCS "control.cpp"
                    INCLUDE_DIRS "include"
                    REQUIRES config current_measure pwm_out speed_measure speed_pid current_pid labview_comm waveform freertos driver)
